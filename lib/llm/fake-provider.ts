import "server-only";

import type {
  GenerateGroundedTextArgs,
  GenerateJsonArgs,
  GroundedSource,
  LLMProvider,
} from "@/lib/llm/provider";

export class FakeProvider implements LLMProvider {
  readonly modelName = "fake-model";
  private readonly responses: Record<string, unknown>;

  constructor(responses: Record<string, unknown>) {
    this.responses = responses;
  }

  async generateJson<T>(args: GenerateJsonArgs<T>): Promise<T> {
    const key = args.promptName;
    if (!key || !(key in this.responses)) {
      throw new Error(
        `FakeProvider missing canned response for prompt "${key ?? "undefined"}"`,
      );
    }

    const entry = this.responses[key];
    const value =
      typeof entry === "function"
        ? (entry as (input: GenerateJsonArgs<T>) => unknown)(args)
        : entry;

    return args.schema.parse(value);
  }

  async generateGroundedText(args: GenerateGroundedTextArgs): Promise<{
    text: string;
    sources: GroundedSource[];
  }> {
    const key = args.promptName;
    if (!key || !(key in this.responses)) {
      throw new Error(
        `FakeProvider missing canned response for prompt "${key ?? "undefined"}"`,
      );
    }

    const entry = this.responses[key];
    const value =
      typeof entry === "function"
        ? (entry as (input: GenerateGroundedTextArgs) => unknown)(args)
        : entry;

    return value as { text: string; sources: GroundedSource[] };
  }
}

