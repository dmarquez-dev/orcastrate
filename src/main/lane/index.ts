/**
 * Public surface of the lane module. Consumers (T4 PodRunner, T6 fixture
 * replay, T7 IPC handlers) import from here, never from the files beneath it.
 */

export { createLaneRouter } from './lane-router';
// The compacted conversation-boundary marker the router strips from CLI data,
// re-exported so router tests can name it without a second copy of the literal.
export { CONVERSATION_COMPACTED_SUBTYPE } from '../../shared/conversation-boundary';
export {
  DISPATCH_TOOL_NAMES,
  REPLAYED_USER_MESSAGE_SUBTYPE,
  SYNTHETIC_USER_MESSAGE_SUBTYPE,
  TERMINAL_TASK_STATUSES,
  isDispatchTool,
  isTerminalTaskStatus,
} from './messages';
