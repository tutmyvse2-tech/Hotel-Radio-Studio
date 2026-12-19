export const json = (data: unknown, status = 200) => Response.json(data, { status });

export const fail = (message: string, status = 400) => Response.json({ error: message }, { status });

export async function readBody<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}

export function errMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
