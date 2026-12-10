import { assistantRequestSchema } from '../../../packages/contracts/src/index.js';
import { ApiEvent, ApiResponse, parseBody, response } from '../http.js';

interface GeminiCandidate { readonly content?: { readonly parts?: readonly { readonly text?: string }[] }; }
interface GeminiResponse { readonly candidates?: readonly GeminiCandidate[]; }

export async function handler(event: ApiEvent): Promise<ApiResponse> {
  try {
    const parsed = assistantRequestSchema.safeParse(parseBody(event));
    if (!parsed.success) return response(422, { code: 'VALIDATION_ERROR', issues: parsed.error.issues });
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return response(503, { code: 'GEMINI_NOT_CONFIGURED' });
    const { question, flight } = parsed.data;
    const prompt = `Eres Aether, asistente conciso de entretenimiento a bordo. Responde en español. Vuelo: ${flight.flightNumber}; origen: ${flight.origin}; destino: ${flight.destination}; altitud: ${flight.altitude} m; velocidad: ${flight.speed} km/h; tiempo restante: ${flight.eta}. Pregunta: ${question}`;
    const result = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL ?? 'gemini-2.5-flash'}:generateContent?key=${apiKey}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 220, temperature: 0.4 } }), signal: AbortSignal.timeout(8000) });
    if (!result.ok) return response(502, { code: 'GEMINI_UPSTREAM_ERROR' });
    const body = await result.json() as GeminiResponse;
    const answer = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('').trim();
    return answer ? response(200, { answer }) : response(502, { code: 'GEMINI_EMPTY_RESPONSE' });
  } catch (error) {
    console.error(JSON.stringify({ requestId: event.requestContext.requestId, error }));
    return response(error instanceof Error && error.message === 'INVALID_JSON' ? 400 : 500, { code: 'ASSISTANT_UNAVAILABLE' });
  }
}
