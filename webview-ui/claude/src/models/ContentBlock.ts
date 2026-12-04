/**
 * ContentBlock type definitions
 *
 * Defines every possible content block type in a message
 */

export interface TextBlock {
  type: 'text';
  text: string;
  isSlashCommand?: boolean;
  /** A server-tagged "narration" thinking block, shown as answer text (utils/narration) */
  narration?: boolean;
}

export interface ThinkingBlock {
  type: 'thinking';
  thinking: string;
}

export interface ImageBlock {
  type: 'image';
  source?: {
    type: 'base64';
    media_type: string;
    data: string;
  };
}

export interface DocumentBlock {
  type: 'document';
  title?: string;
  source?: {
    type: 'base64' | 'text';
    media_type: string;
    data: string;
  };
}

export interface InterruptBlock {
  type: 'interrupt';
  message: string;
  friendlyMessage: string;
}

/** One-line marker between messages (e.g. "Conversation compacted") */
export interface NoticeBlock {
  type: 'notice';
  message: string;
  /** Secondary text after the message, e.g. token counts */
  detail?: string;
  /** codicon name without the `codicon-` prefix */
  icon?: string;
}

/** A hook that failed, blocked, stopped the turn or printed a message (CLI's hook line) */
export interface HookBlock {
  type: 'hook';
  kind: 'error' | 'blocked' | 'stopped' | 'message';
  /** `PreToolUse:Bash`, `UserPromptSubmit`… */
  hookName: string;
  /** stderr / reason / systemMessage */
  output: string;
  exitCode?: number;
  command?: string;
}

export interface SelectionBlock {
  type: 'selection';
  filePath: string;
  label: string;
  startLine?: number;
  endLine?: number;
}

export interface OpenedFileBlock {
  type: 'opened_file';
  filePath: string;
  label: string;
}

export interface DiagnosticsEntry {
  filePath: string;
  line: number;
  column: number;
  message: string;
  code?: string;
  severity?: string;
}

export interface DiagnosticsBlock {
  type: 'diagnostics';
  diagnostics: DiagnosticsEntry[];
}

export interface LLMErrorBlock {
  type: 'llm_error';
  message: string;
}

/**
 * The result of another tab, sent by the extension (Sessions list: "Send result to…", a drop of a
 * card, a finished tab another one was waiting for): `<tab-result from="…" reason="…">…</tab-result>`.
 */
export interface TabResultBlock {
  type: 'tab_result';
  from: string;
  /** 'send' (the user sent it) or 'watch' (this tab was waiting for that one to finish) */
  reason: string;
  text: string;
}

export interface SlashCommandResultBlock {
  type: 'slash_command_result';
  result: string;
  isError: boolean;
}

/**
 * Bash mode (`!command`), as the CLI stores it: `<bash-input>` for the
 * command, `<bash-stdout>`/`<bash-stderr>` for its output (one message or two).
 */
export interface BashBlock {
  type: 'bash';
  command?: string;
  stdout?: string;
  stderr?: string;
}

export interface ToolResultBlock {
  type: 'tool_result';
  tool_use_id: string;
  content: any;
  is_error?: boolean;
}

export interface ToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: any;
}

export type ToolUseContentBlock = ToolUseBlock & {
  toolResult?: ToolResultBlock;
};

import type { UsageReportBlock } from './usageReport';

export type { UsageReportBlock };

export type ContentBlockType =
  | TextBlock
  | ThinkingBlock
  | ImageBlock
  | DocumentBlock
  | InterruptBlock
  | NoticeBlock
  | HookBlock
  | LLMErrorBlock
  | SelectionBlock
  | OpenedFileBlock
  | DiagnosticsBlock
  | SlashCommandResultBlock
  | TabResultBlock
  | UsageReportBlock
  | BashBlock
  | ToolUseContentBlock
  | ToolResultBlock;
