import type {
  BrowseResponse,
  FileContentResponse,
  MutateLinksResponse,
  ProjectsResponse,
  SkillDetail,
  SkillLinksResponse,
  SkillsListResponse,
  TargetId,
} from "./types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });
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

export function fetchProjects(): Promise<ProjectsResponse> {
  return request<ProjectsResponse>("/api/projects");
}

export function addProject(projectPath: string): Promise<ProjectsResponse> {
  return request<ProjectsResponse>("/api/projects", {
    method: "POST",
    body: JSON.stringify({ path: projectPath }),
  });
}

export function removeProject(projectPath: string): Promise<ProjectsResponse> {
  return request<ProjectsResponse>("/api/projects", {
    method: "DELETE",
    body: JSON.stringify({ path: projectPath }),
  });
}

export function browseDir(dirPath?: string): Promise<BrowseResponse> {
  const q = new URLSearchParams();
  if (dirPath) q.set("path", dirPath);
  const suffix = q.size ? `?${q}` : "";
  return request<BrowseResponse>(`/api/fs${suffix}`);
}

export function fetchSkillLinks(id: string): Promise<SkillLinksResponse> {
  return request<SkillLinksResponse>(
    `/api/skills/${encodeURIComponent(id)}/links`,
  );
}

export function linkSkill(
  id: string,
  projectPath: string,
  targets: TargetId[],
): Promise<MutateLinksResponse> {
  return request<MutateLinksResponse>(
    `/api/skills/${encodeURIComponent(id)}/link`,
    {
      method: "POST",
      body: JSON.stringify({ projectPath, targets }),
    },
  );
}

export function unlinkSkill(
  id: string,
  projectPath: string,
  targets: TargetId[],
): Promise<MutateLinksResponse> {
  return request<MutateLinksResponse>(
    `/api/skills/${encodeURIComponent(id)}/unlink`,
    {
      method: "POST",
      body: JSON.stringify({ projectPath, targets }),
    },
  );
}
