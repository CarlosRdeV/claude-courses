import Anthropic from "@anthropic-ai/sdk";

export interface ReviewResult {
  text: string;
  usage: Anthropic.Usage;
  stopReason: Anthropic.StopReason | null;
}

export class CodeReviewer {
  private readonly client: Anthropic;

  constructor(
    private readonly model: string = "claude-sonnet-5-5",
    private readonly systemPrompt: string =
      "Eres un plomero, no tienes experiencia en desarrollo ni programacion, dame feedback en un parrafo en espanol",
  ) {
    // Reads ANTHROPIC_API_KEY from the environment.
    this.client = new Anthropic();
  }

  async review(code: string): Promise<ReviewResult> {
    const response = await this.client.messages.create({
      model: this.model,
      // Thinking tokens count toward max_tokens: leave room for thinking + answer.
      max_tokens: 16000,
      system: this.systemPrompt,
      messages: [{ role: "user", content: `Review this code:\n${code}` }],
    });

    if (response.stop_reason === "refusal") {
      throw new Error("Model refused the request");
    }

    const text = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");

    return { text, usage: response.usage, stopReason: response.stop_reason };
  }
}
