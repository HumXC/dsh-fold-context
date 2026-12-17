import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import type { ContextFormed, Message, UserMessage } from "@deepseek-ai/dsh-llm";
import type { SessionEvent } from "@deepseek-ai/dsh-session";
import { typedId, ID_PATTERN, CONTROL_TOOLS, appendOne, type ContextIdPrefix } from "./protocol.js";
import { characterCount } from "./summary-policy.js";
import {
    attachmentBlockSchema,
    attachmentSlotSchema,
    isAttachmentBlock,
} from "./attachment-numbering.js";

export const ALLOCATION_SOURCE = "fold-context-allocation";
const idSchema = z.string().regex(ID_PATTERN);
export interface AllocationNoticeExtras {}
declare module "@deepseek-ai/dsh-llm" {
    interface MessageSourceMap {
        "fold-context-allocation": {
            kind: typeof ALLOCATION_SOURCE;
        } & ContextFormed &
            AllocationNoticeExtras;
    }
}
const slotSchema = z.object({
    id: idSchema,
    role: z.enum(["user", "assistant", "tool"]),
    status: z.enum(["reserved", "bound", "abandoned", "summarized"]),
    reservationSeq: z.number().int().nonnegative(),
    sourceSeq: z.number().int().nonnegative().nullable(),
    currentSeq: z.number().int().nonnegative().nullable(),
    messageId: z.string().nullable(),
    turn: z.number().int().nonnegative(),
    step: z.number().int().nonnegative(),
    callId: z.string().nullable(),
    callSeq: z.number().int().nonnegative().nullable(),
    tool: z.string().nullable(),
    declared: z.boolean(),
    replayProtected: z.boolean(),
    summaryShape: z.array(
        z.object({
            type: z.string(),
            callId: z.string().nullable(),
            attachment: attachmentBlockSchema.nullable(),
            characters: z.number().int().nonnegative(),
            offloaded: z.boolean(),
        }),
    ),
});
export const numberingSchema = z.object({
    nextNumber: z.number().int().positive().safe(),
    nextToolNumber: z.number().int().positive().safe(),
    nextAttachmentNumber: z.number().int().positive().safe(),
    nextUserNumber: z.number().int().positive().safe(),
    nextAssistantNumber: z.number().int().positive().safe(),
    slots: z.array(slotSchema),
    attachments: z.array(attachmentSlotSchema),
});
export type NumberingState = z.infer<typeof numberingSchema>;
export type NumberSlot = z.infer<typeof slotSchema>;
export const initialNumbering = (): NumberingState => ({
    nextNumber: 1,
    nextToolNumber: 1,
    nextAttachmentNumber: 1,
    nextUserNumber: 1,
    nextAssistantNumber: 1,
    slots: [],
    attachments: [],
});
function rolePrefix(role: NumberSlot["role"]): ContextIdPrefix {
    if (role === "tool") return "t";
    if (role === "user") return "u";
    return "m";
}
export function isNumberedInput(message: UserMessage): boolean {
    return ![
        ALLOCATION_SOURCE,
        "runtime-context",
        "compact-checkpoint",
        "fold-context-attachment-recovery",
        "fold-context-session-summary",
    ].includes(message.source.kind);
}
interface NumberingIndex {
    owner: NumberingState;
    slotIndexById: Map<string, number>;
    slotIndexBySourceSeq: Map<number, number>;
    attachmentIndexById: Map<string, number>;
    reservedSlots: Set<number>;
    abandonedToolSlots: Set<number>;
}

const numberingIndices = new WeakMap<NumberingState, NumberingIndex>();

function buildNumberingIndex(state: NumberingState): NumberingIndex {
    const slotIndexById = new Map<string, number>();
    const slotIndexBySourceSeq = new Map<number, number>();
    const attachmentIndexById = new Map<string, number>();
    const reservedSlots = new Set<number>();
    const abandonedToolSlots = new Set<number>();
    for (let i = 0; i < state.slots.length; i++) {
        const slot = state.slots[i]!;
        slotIndexById.set(slot.id, i);
        if (slot.sourceSeq !== null) slotIndexBySourceSeq.set(slot.sourceSeq, i);
        if (slot.status === "reserved") reservedSlots.add(i);
        else if (slot.role === "tool" && slot.status === "abandoned") abandonedToolSlots.add(i);
    }
    for (let i = 0; i < state.attachments.length; i++) {
        attachmentIndexById.set(state.attachments[i]!.id, i);
    }
    const index: NumberingIndex = {
        owner: state,
        slotIndexById,
        slotIndexBySourceSeq,
        attachmentIndexById,
        reservedSlots,
        abandonedToolSlots,
    };
    numberingIndices.set(state, index);
    return index;
}

function getNumberingIndex(state: NumberingState): NumberingIndex {
    const existing = numberingIndices.get(state);
    if (existing !== undefined && existing.owner === state) return existing;
    return buildNumberingIndex(state);
}

function transferNumberingIndex(
    prev: NumberingState,
    next: NumberingState,
    index: NumberingIndex,
): NumberingIndex {
    numberingIndices.delete(prev);
    index.owner = next;
    numberingIndices.set(next, index);
    return index;
}

export function slotById(state: NumberingState, id: string): NumberSlot | undefined {
    const idx = getNumberingIndex(state).slotIndexById.get(id);
    return idx === undefined ? undefined : state.slots[idx];
}

export function slotBySourceSeq(state: NumberingState, seq: number): NumberSlot | undefined {
    const idx = getNumberingIndex(state).slotIndexBySourceSeq.get(seq);
    return idx === undefined ? undefined : state.slots[idx];
}

export function attachmentById(
    state: NumberingState,
    id: string,
): NumberingState["attachments"][number] | undefined {
    const idx = getNumberingIndex(state).attachmentIndexById.get(id);
    return idx === undefined ? undefined : state.attachments[idx];
}

function shapeOf(message: Message): NumberSlot["summaryShape"] {
    return message.content.map((block) => ({
        type: block.type,
        callId: block.type === "tool-call" ? block.id : null,
        attachment: isAttachmentBlock(block) ? attachmentBlockSchema.parse(block) : null,
        characters: block.type === "reasoning" ? characterCount(block.text) : 0,
        offloaded: block.type === "image" && block.offloaded === true,
    }));
}
function bindAttachmentsForSlot(
    state: NumberingState,
    owner: NumberSlot,
    index?: NumberingIndex,
): NumberingState {
    if (owner.currentSeq === null || CONTROL_TOOLS.has(owner.tool ?? "")) return state;
    let hasAttachment = false;
    for (let i = 0; i < owner.summaryShape.length; i++) {
        if (owner.summaryShape[i]!.attachment !== null) {
            hasAttachment = true;
            break;
        }
    }
    if (!hasAttachment) return state;
    let nextAttachmentNumber = state.nextAttachmentNumber;
    let nextNumber = state.nextNumber;
    let existingBlocks: Set<number> | null = null;
    if (state.attachments.length > 0) {
        for (let i = 0; i < state.attachments.length; i++) {
            const item = state.attachments[i]!;
            if (item.ownerId === owner.id && item.currentBlockIndex !== null) {
                if (existingBlocks === null) existingBlocks = new Set();
                existingBlocks.add(item.currentBlockIndex);
            }
        }
    }
    let added: NumberingState["attachments"] | null = null;
    for (let blockIndex = 0; blockIndex < owner.summaryShape.length; blockIndex++) {
        const shape = owner.summaryShape[blockIndex]!;
        if (shape.attachment === null || existingBlocks?.has(blockIndex)) continue;
        const id = typedId("a", nextAttachmentNumber++);
        nextNumber += 1;
        if (!Number.isSafeInteger(nextAttachmentNumber) || !Number.isSafeInteger(nextNumber))
            throw new Error("fold-context: numbering exhausted");
        if (added === null) added = [];
        added.push({
            id,
            kind: shape.attachment.type,
            ownerId: owner.id,
            role: owner.role,
            sourceSeq: owner.currentSeq,
            currentSeq: owner.currentSeq,
            blockIndex,
            currentBlockIndex: blockIndex,
            status: "bound" as const,
            block: shape.attachment,
            declared: true,
        });
    }
    if (added === null) return state;
    const len = state.attachments.length;
    const attachments = new Array<NumberingState["attachments"][number]>(len + added.length);
    for (let i = 0; i < len; i++) attachments[i] = state.attachments[i]!;
    for (let i = 0; i < added.length; i++) attachments[len + i] = added[i]!;
    const base = len;
    const next: NumberingState = { ...state, nextNumber, nextAttachmentNumber, attachments };
    if (index !== undefined && index.owner === state) {
        transferNumberingIndex(state, next, index);
        for (let i = 0; i < added.length; i++) {
            index.attachmentIndexById.set(added[i]!.id, base + i);
        }
    }
    return next;
}
const imageOffloadSchema = z.object({
    targets: z.array(
        z.object({
            seq: z.number().int().nonnegative().safe(),
            imageIndexes: z.array(z.number().int().nonnegative().safe()),
        }),
    ),
});
function makeReservedSlot(
    number: number,
    event: SessionEvent,
    values: Pick<NumberSlot, "role" | "turn" | "step"> &
        Partial<Pick<NumberSlot, "callId" | "tool" | "declared" | "replayProtected" | "callSeq">>,
): NumberSlot {
    return {
        id: typedId(rolePrefix(values.role), number),
        status: "reserved",
        reservationSeq: event.seq,
        sourceSeq: null,
        currentSeq: null,
        messageId: null,
        callId: null,
        callSeq: null,
        tool: null,
        declared: false,
        replayProtected: false,
        summaryShape: [],
        ...values,
    };
}
function bind(slot: NumberSlot, event: SessionEvent, message: Message): NumberSlot {
    return {
        ...slot,
        status: "bound",
        declared: true,
        sourceSeq: event.seq,
        currentSeq: event.seq,
        messageId: message.id,
        replayProtected:
            slot.replayProtected ||
            (message.role === "assistant" && message.source.replayState !== undefined),
        summaryShape: shapeOf(message),
    };
}
function abandon(state: NumberingState, matches: (slot: NumberSlot) => boolean): NumberingState {
    const idx = getNumberingIndex(state);
    if (idx.reservedSlots.size === 0) return state;
    let matched: number[] | null = null;
    for (const slotIndex of idx.reservedSlots) {
        if (matches(state.slots[slotIndex]!)) {
            if (matched === null) matched = [];
            matched.push(slotIndex);
        }
    }
    if (matched === null) return state;
    const slots = state.slots.slice();
    for (let i = 0; i < matched.length; i++) {
        const slotIndex = matched[i]!;
        slots[slotIndex] = { ...slots[slotIndex]!, status: "abandoned" as const };
    }
    const next: NumberingState = { ...state, slots };
    transferNumberingIndex(state, next, idx);
    for (let i = 0; i < matched.length; i++) {
        const slotIndex = matched[i]!;
        idx.reservedSlots.delete(slotIndex);
        if (slots[slotIndex]!.role === "tool") idx.abandonedToolSlots.add(slotIndex);
    }
    return next;
}
export function foldNumbering(state: NumberingState, event: SessionEvent): NumberingState {
    const candidate: { type: string; data: unknown } = event;
    if (candidate.type === "image/offload") {
        const { targets } = imageOffloadSchema.parse(candidate.data);
        const indexes = new Map<number, Set<number>>();
        for (const target of targets) {
            const selected = indexes.get(target.seq) ?? new Set<number>();
            for (const index of target.imageIndexes) selected.add(index);
            indexes.set(target.seq, selected);
        }
        let slots: NumberSlot[] | null = null;
        for (let i = 0; i < state.slots.length; i++) {
            const slot = state.slots[i]!;
            const selected = slot.currentSeq === null ? undefined : indexes.get(slot.currentSeq);
            if (selected === undefined) continue;
            if (slots === null) slots = state.slots.slice();
            let imageIndex = 0;
            slots[i] = {
                ...slot,
                summaryShape: slot.summaryShape.map((block) =>
                    block.type === "image" && selected.has(imageIndex++)
                        ? { ...block, offloaded: true }
                        : block,
                ),
            };
        }
        if (slots === null) return state;
        const idx = getNumberingIndex(state);
        const next: NumberingState = { ...state, slots };
        transferNumberingIndex(state, next, idx);
        return next;
    }
    if (event.type === "session/end-seed" || event.type === "turn/end")
        return abandon(state, () => true);
    if (event.type === "step/end")
        return abandon(
            state,
            (slot) => slot.turn === event.data.turn && slot.step === event.data.step,
        );
    if (event.surfaceOp === "append" && event.type === "user/message") {
        if (!isNumberedInput(event.data)) return state;
        if (!Number.isSafeInteger(state.nextNumber + 1))
            throw new Error("fold-context: numbering exhausted");
        const idx = getNumberingIndex(state);
        const bound = bind(
            makeReservedSlot(state.nextUserNumber, event, { role: "user", turn: 0, step: 0 }),
            event,
            event.data,
        );
        const newSlotIndex = state.slots.length;
        const slots = appendOne(state.slots, bound);
        const next: NumberingState = {
            ...state,
            nextNumber: state.nextNumber + 1,
            nextUserNumber: state.nextUserNumber + 1,
            slots,
        };
        transferNumberingIndex(state, next, idx);
        idx.slotIndexById.set(bound.id, newSlotIndex);
        idx.slotIndexBySourceSeq.set(event.seq, newSlotIndex);
        return bindAttachmentsForSlot(next, bound, idx);
    }
    if (event.surfaceOp === "append" && event.type === "assistant/message") {
        const { turn, step, message } = event.data;
        const idx = getNumberingIndex(state);
        let toolCallCount = 0;
        for (let i = 0; i < message.content.length; i++) {
            if (message.content[i]!.type === "tool-call") toolCallCount++;
        }
        const neededNumbers = 1 + toolCallCount;
        if (!Number.isSafeInteger(state.nextNumber + neededNumbers))
            throw new Error("fold-context: numbering exhausted");
        let nextNumber = state.nextNumber;
        let nextAssistantNumber = state.nextAssistantNumber;
        let nextToolNumber = state.nextToolNumber;
        const prevLen = state.slots.length;
        const slots = new Array<NumberSlot>(prevLen + neededNumbers);
        for (let i = 0; i < prevLen; i++) slots[i] = state.slots[i]!;
        let writeIndex = prevLen;
        const bound = bind(
            makeReservedSlot(nextAssistantNumber++, event, { role: "assistant", turn, step }),
            event,
            message,
        );
        nextNumber += 1;
        const slotIndex = writeIndex++;
        slots[slotIndex] = bound;
        const addedToolIndices: number[] = [];
        if (toolCallCount > 0) {
            const replayProtected = message.source.replayState !== undefined;
            for (let i = 0; i < message.content.length; i++) {
                const block = message.content[i]!;
                if (block.type === "tool-call") {
                    const toolSlot = makeReservedSlot(nextToolNumber++, event, {
                        role: "tool",
                        turn,
                        step,
                        callId: block.id,
                        tool: block.name,
                        replayProtected,
                    });
                    nextNumber += 1;
                    const toolIdx = writeIndex++;
                    slots[toolIdx] = toolSlot;
                    addedToolIndices.push(toolIdx);
                }
            }
        }
        const next: NumberingState = {
            ...state,
            nextNumber,
            nextAssistantNumber,
            nextToolNumber,
            slots,
        };
        transferNumberingIndex(state, next, idx);
        idx.slotIndexById.set(bound.id, slotIndex);
        idx.slotIndexBySourceSeq.set(event.seq, slotIndex);
        for (let i = 0; i < addedToolIndices.length; i++) {
            const toolIdx = addedToolIndices[i]!;
            idx.slotIndexById.set(slots[toolIdx]!.id, toolIdx);
            idx.reservedSlots.add(toolIdx);
        }
        return bindAttachmentsForSlot(next, bound, idx);
    }
    if (event.type === "tool/call") {
        const { turn, step, callId, name } = event.data;
        const idx = getNumberingIndex(state);
        let slotIndex = -1;
        for (const candidateIndex of idx.reservedSlots) {
            const slot = state.slots[candidateIndex]!;
            if (
                slot.role === "tool" &&
                slot.turn === turn &&
                slot.step === step &&
                slot.callId === callId &&
                slot.callSeq === null
            ) {
                if (slotIndex < 0 || candidateIndex < slotIndex) slotIndex = candidateIndex;
            }
        }
        if (slotIndex < 0 && !Number.isSafeInteger(state.nextNumber + 1))
            throw new Error("fold-context: numbering exhausted");
        let slots: NumberSlot[];
        let nextNumber = state.nextNumber;
        let nextToolNumber = state.nextToolNumber;
        let created = false;
        if (slotIndex < 0) {
            created = true;
            const slot = makeReservedSlot(nextToolNumber++, event, {
                role: "tool",
                turn,
                step,
                callId,
                tool: name,
                callSeq: event.seq,
            });
            nextNumber += 1;
            slotIndex = state.slots.length;
            slots = appendOne(state.slots, slot);
        } else {
            slots = state.slots.slice();
            slots[slotIndex] = { ...slots[slotIndex]!, callSeq: event.seq };
        }
        const next: NumberingState = { ...state, nextNumber, nextToolNumber, slots };
        transferNumberingIndex(state, next, idx);
        if (created) {
            idx.slotIndexById.set(slots[slotIndex]!.id, slotIndex);
            idx.reservedSlots.add(slotIndex);
        }
        return next;
    }
    if (event.surfaceOp === "append" && event.type === "tool/result") {
        const { turn, step, message } = event.data;
        const idx = getNumberingIndex(state);
        const callId = message.source.callId;
        const sources = event.sourceEventSeqs;
        let slotIndex = -1;
        const checkCandidate = (candidateIndex: number) => {
            if (slotIndex >= 0 && candidateIndex >= slotIndex) return;
            const slot = state.slots[candidateIndex]!;
            if (
                slot.role === "tool" &&
                slot.turn === turn &&
                slot.step === step &&
                slot.callId === callId &&
                (sources === undefined || sources.some((seq) => seq === slot.callSeq))
            ) {
                slotIndex = candidateIndex;
            }
        };
        for (const candidateIndex of idx.reservedSlots) checkCandidate(candidateIndex);
        for (const candidateIndex of idx.abandonedToolSlots) checkCandidate(candidateIndex);
        if (slotIndex < 0) throw new Error("fold-context: tool result has no preceding allocation");
        const bound = bind(state.slots[slotIndex]!, event, message);
        const slots = state.slots.slice();
        slots[slotIndex] = bound;
        const next: NumberingState = { ...state, slots };
        transferNumberingIndex(state, next, idx);
        idx.reservedSlots.delete(slotIndex);
        idx.abandonedToolSlots.delete(slotIndex);
        idx.slotIndexBySourceSeq.set(event.seq, slotIndex);
        return bindAttachmentsForSlot(next, bound, idx);
    }
    return state;
}
/** Replacements keep original occurrence identity; content is never parsed for labels. */
export function replaceNumberedSurface(
    state: NumberingState,
    event: SessionEvent,
    removed: readonly number[],
    releasedIds: ReadonlySet<string> = new Set(),
): NumberingState {
    if (removed.length === 0) return state;
    const removedSet = new Set(removed);
    let affectedCount = 0;
    for (let i = 0; i < state.slots.length; i++) {
        const seq = state.slots[i]!.currentSeq;
        if (seq !== null && removedSet.has(seq)) affectedCount++;
    }
    const message =
        event.type === "user/message"
            ? event.data
            : event.type === "assistant/message" || event.type === "tool/result"
              ? event.data.message
              : null;
    let replacedInPlace: NumberSlot | null = null;
    const slots = state.slots.map((slot) => {
        if (slot.currentSeq === null || !removedSet.has(slot.currentSeq)) return slot;
        if (affectedCount === 1 && message?.role === slot.role && message.id === slot.messageId) {
            replacedInPlace = { ...slot, currentSeq: event.seq, summaryShape: shapeOf(message) };
            return replacedInPlace;
        }
        return { ...slot, currentSeq: null, status: "summarized" as const, summaryShape: [] };
    });
    const used = new Set<string>();
    const attachments =
        state.attachments.length === 0
            ? state.attachments
            : state.attachments.map((item) => {
                  if (item.currentSeq === null || !removedSet.has(item.currentSeq)) return item;
                  if (releasedIds.has(item.id) || releasedIds.has(item.ownerId))
                      return {
                          ...item,
                          currentSeq: null,
                          currentBlockIndex: null,
                          status: "summarized" as const,
                      };
                  const owner =
                      replacedInPlace !== null && replacedInPlace.id === item.ownerId
                          ? replacedInPlace
                          : slots.find((slot) => slot.id === item.ownerId);
                  if (owner?.currentSeq === event.seq && message !== null) {
                      const matches = owner.summaryShape.flatMap((shape, index) =>
                          shape.attachment?.type === item.block.type &&
                          isDeepStrictEqual(shape.attachment.attachment, item.block.attachment) &&
                          !used.has(`${owner.id}:${index}`)
                              ? [index]
                              : [],
                      );
                      const index = matches.includes(item.currentBlockIndex ?? -1)
                          ? item.currentBlockIndex!
                          : matches[0];
                      if (index !== undefined) {
                          used.add(`${owner.id}:${index}`);
                          return { ...item, currentSeq: event.seq, currentBlockIndex: index };
                      }
                  }
                  return {
                      ...item,
                      currentSeq: null,
                      currentBlockIndex: null,
                      status: "summarized" as const,
                  };
              });
    const next: NumberingState = { ...state, slots, attachments };
    return replacedInPlace === null ? next : bindAttachmentsForSlot(next, replacedInPlace);
}
