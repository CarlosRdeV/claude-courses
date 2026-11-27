
import Anthropic from "@anthropic-ai/sdk";
import { CodeReviewer } from "./CodeReviewer.ts";

const buggyCode = `
function add(a, b) {
  return a - b;
}
`;

const reviewer = new CodeReviewer();

try {
  const { text, usage } = await reviewer.review(buggyCode);
  console.log(text);
  console.log(
    `\n[tokens] input: ${usage.input_tokens} | output: ${usage.output_tokens}`,
  );
} catch (error) {
  if (error instanceof Anthropic.AuthenticationError) {
    console.error("API key inválida o no cargada (revisa ANTHROPIC_API_KEY en .env.local)");
  } else if (error instanceof Anthropic.NotFoundError) {
    console.error("Modelo no encontrado:", error.message);
  } else if (error instanceof Anthropic.RateLimitError) {
    console.error("Rate limit, reintenta luego");
  } else if (error instanceof Anthropic.APIError) {
    console.error(`API error ${error.status}:`, error.message);
  } else {
    throw error;
  }
  process.exitCode = 1;
}
