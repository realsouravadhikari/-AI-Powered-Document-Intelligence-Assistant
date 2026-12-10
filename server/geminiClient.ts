import { GoogleGenAI, ThinkingLevel } from "@google/genai";

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please verify your API key in Settings > Secrets."
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedClient;
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const ai = getGeminiClient();
  const vectors: number[][] = [];
  const batchSize = 16;

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const result = await ai.models.embedContent({
      model: "gemini-embedding-2",
      contents: batch,
    });
    const embeddings = result.embeddings ?? [];
    if (embeddings.length !== batch.length) {
      throw new Error("Embedding service returned an unexpected vector count.");
    }
    for (const item of embeddings) {
      if (!item.values || item.values.length === 0) {
        throw new Error("Embedding service returned an empty vector.");
      }
      vectors.push(item.values);
    }
  }
  return vectors;
}

export interface RetrievedChunkContext {
  documentName: string;
  pageNumber: number;
  chunkIndex: number;
  content: string;
  score: number;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export const NOT_FOUND_MESSAGE =
  "I could not find sufficient information in the uploaded documents to answer this question.";

export async function generateGroundedAnswer(params: {
  question: string;
  chunks: RetrievedChunkContext[];
  history?: ChatTurn[];
}): Promise<{ answer: string; grounded: boolean }> {
  const { question, chunks, history = [] } = params;

  if (chunks.length === 0) {
    return { answer: NOT_FOUND_MESSAGE, grounded: false };
  }

  const ai = getGeminiClient();

  const formattedContext = chunks
    .map(
      (chunk, index) =>
        `[Source ${index + 1} | Document: "${chunk.documentName}" | Page ${chunk.pageNumber}]\n${chunk.content}`
    )
    .join("\n\n---\n\n");

  const recentHistory = history
    .slice(-6)
    .map((turn) => `${turn.role === "user" ? "User" : "Assistant"}: ${turn.content}`)
    .join("\n");

  const systemInstruction = [
    "You are DocuMind, a precise document intelligence assistant.",
    "Answer the user's question STRICTLY and EXCLUSIVELY using the provided document excerpts.",
    "Rules:",
    "1. Never use outside knowledge, assumptions, or facts not explicitly stated in the provided excerpts.",
    `2. If the provided excerpts do not contain enough information to answer the question accurately, reply with this exact sentence and nothing else: "${NOT_FOUND_MESSAGE}"`,
    "3. Keep your answer clear, structured, and concise. Use bullet points when listing policies, criteria, or benefits.",
    "4. Mention the document name and page number naturally when citing key facts (for example, '(Page 2)').",
  ].join("\n");

  const userPrompt = [
    recentHistory ? `Recent Conversation History:\n${recentHistory}\n` : "",
    `Retrieved Document Excerpts:\n${formattedContext}\n`,
    `User Question: ${question}`,
  ]
    .filter(Boolean)
    .join("\n");

  const response = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents: userPrompt,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const text = (response.text ?? "").trim();
  if (!text) {
    throw new Error("The language model returned an empty response.");
  }

  const normalized = text.replace(/^["']|["']$/g, "").trim();
  const isNotFound =
    normalized.toLowerCase() === NOT_FOUND_MESSAGE.toLowerCase() ||
    normalized.toLowerCase().includes("could not find sufficient information in the uploaded documents");

  return {
    answer: isNotFound ? NOT_FOUND_MESSAGE : text,
    grounded: !isNotFound,
  };
}
