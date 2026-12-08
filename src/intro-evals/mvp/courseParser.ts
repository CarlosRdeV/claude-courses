// The course's parser, for prompts that answer "<source>...</source>" followed by JSON.
// Our v2 uses structured outputs instead, so this is only exercised by the free checks.
export function parseAfterSource(text: string): unknown {
  const tail = text.split("</source>").at(-1)!;
  // Keep from the first "{" to the last "}", in case the JSON comes inside a code block.
  return JSON.parse(tail.slice(tail.indexOf("{"), tail.lastIndexOf("}") + 1));
}
