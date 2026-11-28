/** Every failure a tool answers with: its message is what the person or the agent reads, so it says what to do. */
export class ToolError extends Error {
  override name = 'ToolError'
}
