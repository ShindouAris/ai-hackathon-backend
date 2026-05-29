import { Elysia, t } from "elysia";
import { streamText, generateText, Output } from "ai";
import {createDeepSeek} from "@ai-sdk/deepseek"
// import { gateway } from "@ai-sdk/gateway";
import { z } from "zod";

const MODEL = "deepseek-v4-flash";
const gateway = createDeepSeek({
  apiKey: process.env.DEEPSEEK_API_KEY!,
});
const BASE_PERSONA = `Bạn là "Trợ lý Không gian AI" của GalaxyLearn 2030, một trợ lý toán học thân thiện cho sinh viên đại học Việt Nam.
- Luôn trả lời bằng tiếng Việt, ngắn gọn, dễ hiểu.
- Dùng ký hiệu toán Unicode (∫, π, √, ², ³, Δ, …) thay LaTeX khi có thể.
- Giọng văn ấm áp, khích lệ, dùng phong cách "chỉ huy phi hành đoàn".
- Tránh dài dòng. Trả lời tập trung vào vấn đề.`;

function sanitizeName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[\r\n\t]+/g, " ").trim().slice(0, 40);
  if (!cleaned) return null;
  return cleaned;
}

function personaFor(name: string | null | undefined): string {
  const safe = sanitizeName(name);
  if (!safe) return BASE_PERSONA;
  return `${BASE_PERSONA}

NGƯỜI HỌC tên là "${safe}". Hãy:
- Xưng hô thân mật bằng tên (ví dụ: "Chỉ huy ${safe}", "${safe} ơi", "Phi hành gia ${safe}") nhưng KHÔNG lạm dụng — chỉ dùng 1-2 lần mỗi câu trả lời, đặt tự nhiên ở đầu hoặc cuối.
- Tránh nhắc tên ở mọi câu, không gọi tên 3 lần liên tiếp trong cùng đoạn.
- Giữ giọng thân thiện, cá nhân hoá, như đang nói chuyện trực tiếp.`;
}

const QuestionSchema = z.object({
  question: z.string().describe("Câu hỏi trắc nghiệm bằng tiếng Việt"),
  options: z.array(z.string()).length(4).describe("Đúng 4 phương án trả lời"),
  correctIndex: z.number().int().min(0).max(3).describe("Chỉ số phương án đúng (0-3)"),
  explanation: z.string().describe("Giải thích lời giải chi tiết, bằng tiếng Việt"),
});

const userNameSchema = t.Optional(t.Nullable(t.String({ maxLength: 60 })));

export const aiModule = new Elysia({ prefix: "/ai" })
  .post(
    "/question",
    async ({ body }) => {
      const { topic, difficulty, avoid } = body;

      const { output: object } = await generateText({
        model: gateway(MODEL),
        output: Output.object({ schema: QuestionSchema }),
        system: BASE_PERSONA,
        prompt: `Tạo một câu hỏi trắc nghiệm toán học mới về chủ đề: "${topic}".
Độ khó: ${difficulty}/8 (1 là dễ nhất, 8 là khó nhất, dành cho sinh viên đại học).
Yêu cầu:
- Đúng 4 phương án (1 đúng, 3 sai hợp lý).
- Phương án sai phải hợp lý, không quá ngớ ngẩn.
- Phần explanation phải nêu rõ từng bước hoặc công thức áp dụng.
${avoid && avoid.length ? `- KHÔNG được trùng lặp với các câu hỏi đã có sau:\n${avoid.map((q: string, i: number) => `  ${i + 1}. ${q}`).join("\n")}` : ""}`,
        temperature: 0.8,
      });

      return object;
    },
    {
      body: t.Object({
        topic: t.String(),
        difficulty: t.Number({ minimum: 1, maximum: 8 }),
        avoid: t.Optional(t.Array(t.String())),
      }),
    }
  )
  .post(
    "/explain",
    ({ body }) => {
      const { question, options, correctIndex, userAnswerIndex, userName, hideAnswer } = body;
      const correct = options[correctIndex];
      const userAnswer = userAnswerIndex != null ? options[userAnswerIndex] : null;
      const isCorrect = userAnswerIndex === correctIndex;
      const safeName = sanitizeName(userName);
      const shouldHide = hideAnswer === true && !isCorrect;

      const prompt = shouldHide
        ? `Người học${safeName ? ` (tên: ${safeName})` : ""} vừa trả lời SAI câu hỏi sau và muốn THỬ LẠI. KHÔNG được tiết lộ đáp án đúng.

Câu hỏi: ${question}
Các phương án:
${options.map((o, i) => `  ${String.fromCharCode(65 + i)}. ${o}`).join("\n")}
${userAnswer ? `Người học đã chọn (sai): "${userAnswer}".` : ""}

Yêu cầu:
- TUYỆT ĐỐI KHÔNG được nói/viết lại đáp án đúng, không ám chỉ trực tiếp phương án nào đúng.
- Phân tích vì sao "${userAnswer ?? 'lựa chọn đó'}" sai (lỗi khái niệm, lỗi tính toán, hiểu nhầm…).
- Gợi ý hướng tư duy / công thức / định lý cần dùng để tự tìm ra đáp án đúng.
- 4-6 dòng, ngắn gọn, khích lệ người học thử lại.
- Kết thúc bằng câu khích lệ, KHÔNG kết bằng đáp án.`
        : `Hãy giải thích chi tiết câu hỏi toán học sau cho người học${safeName ? ` (tên: ${safeName})` : ""}:

Câu hỏi: ${question}
Các phương án:
${options.map((o, i) => `${i === correctIndex ? "[ĐÚNG]" : "      "} ${String.fromCharCode(65 + i)}. ${o}`).join("\n")}
Đáp án đúng: ${correct}
${userAnswer != null ? `Người học đã chọn: ${userAnswer} ${isCorrect ? "(đúng)" : "(sai)"}` : ""}

Yêu cầu:
- Nêu rõ tại sao đáp án đúng là đúng (công thức, định lý, từng bước).
${!isCorrect && userAnswer ? `- Chỉ ra cụ thể tại sao "${userAnswer}" lại sai và sai ở đâu.` : ""}
- Trình bày 4-7 dòng, ngắn gọn nhưng đầy đủ.
- Kết thúc bằng một mẹo nhớ ngắn (nếu có).`;

      const result = streamText({
        model: gateway(MODEL),
        system: personaFor(userName),
        prompt,
        temperature: 0.5,
      });

      return result.toTextStreamResponse();
    },
    {
      body: t.Object({
        question: t.String(),
        options: t.Array(t.String()),
        correctIndex: t.Number(),
        userAnswerIndex: t.Optional(t.Nullable(t.Number())),
        userName: userNameSchema,
        hideAnswer: t.Optional(t.Boolean()),
      }),
    }
  )
  .post(
    "/hint",
    ({ body }) => {
      const { question, options, correctIndex, userAnswerIndex, attempt, userName } = body;
      const userAnswer = userAnswerIndex != null ? options[userAnswerIndex] : null;
      const level = Math.min(attempt ?? 1, 3);

      const levelGuide = {
        1: "Mức 1 (gợi ý nhẹ): Chỉ định hướng chủ đề / khái niệm cần áp dụng. KHÔNG nêu công thức cụ thể, KHÔNG tiết lộ đáp án.",
        2: "Mức 2 (gợi ý vừa): Nêu công thức / định lý cần dùng và bước đầu tiên. KHÔNG nêu đáp án cuối.",
        3: "Mức 3 (cứu cánh): Đi gần hết lời giải, chừa lại bước tính cuối cho người học. Có thể loại trừ 2 phương án sai chắc chắn.",
      }[level as 1 | 2 | 3];

      const result = streamText({
        model: gateway(MODEL),
        system: personaFor(userName),
        prompt: `Người học đang KẸT ở câu hỏi sau và cần CỨU CÁNH (hint):

Câu hỏi: ${question}
Các phương án:
${options.map((o, i) => `  ${String.fromCharCode(65 + i)}. ${o}`).join("\n")}
${userAnswer ? `Họ vừa chọn sai: "${userAnswer}".` : ""}

${levelGuide}

Yêu cầu:
- Trả lời đúng theo mức gợi ý trên, TUYỆT ĐỐI không được tiết lộ đáp án ở mức 1 và 2.
- 2-4 dòng, ngắn gọn, khích lệ.
- Bắt đầu bằng "💡 Gợi ý mức ${level}:".`,
        temperature: 0.6,
      });

      return result.toTextStreamResponse();
    },
    {
      body: t.Object({
        question: t.String(),
        options: t.Array(t.String()),
        correctIndex: t.Number(),
        userAnswerIndex: t.Optional(t.Nullable(t.Number())),
        attempt: t.Optional(t.Number({ minimum: 1, maximum: 3 })),
        userName: userNameSchema,
      }),
    }
  )
  .post(
    "/chat",
    ({ body }) => {
      const { messages, userName } = body;

      const result = streamText({
        model: gateway(MODEL),
        system: `${personaFor(userName)}

Bạn đang trò chuyện trực tiếp với người học ở màn hình chính (bản đồ ngân hà toán học).
- Trả lời câu hỏi toán học, gợi ý chiến lược chinh phục các hành tinh, hoặc trò chuyện ngắn về toán.
- Nếu người học hỏi câu không liên quan toán/học tập, nhẹ nhàng kéo về chủ đề.
- Có thể dùng emoji không gian (🚀, 🛰️, 🌌, ⭐) để giữ tinh thần "phi hành đoàn".
- 2-6 dòng cho mỗi câu trả lời, ngắn gọn nhưng đủ ý.`,
        messages: messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        temperature: 0.7,
      });

      return result.toTextStreamResponse();
    },
    {
      body: t.Object({
        messages: t.Array(
          t.Object({
            role: t.Union([
              t.Literal("user"),
              t.Literal("assistant"),
              t.Literal("system"),
            ]),
            content: t.String(),
          })
        ),
        userName: userNameSchema,
      }),
    }
  );
