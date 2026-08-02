import type {
  FileContentResponse,
  SkillDetail,
  SkillsListResponse,
} from "./types";

async function request<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export function fetchSkills(): Promise<SkillsListResponse> {
  return request<SkillsListResponse>("/api/skills");
}

export function fetchSkill(id: string): Promise<SkillDetail> {
  return request<SkillDetail>(`/api/skills/${encodeURIComponent(id)}`);
}

export function fetchSkillFile(
  id: string,
  filePath: string,
): Promise<FileContentResponse> {
  const q = new URLSearchParams({ path: filePath });
  return request<FileContentResponse>(
    `/api/skills/${encodeURIComponent(id)}/file?${q}`,
  );
}
