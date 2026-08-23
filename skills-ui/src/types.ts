export type FileNode = {
  name: string;
  path: string;
  type: "file" | "dir";
  children?: FileNode[];
};

export type SkillCategory = {
  id: string;
  label: string;
};

export type SkillSummary = {
  id: string;
  name: string;
  description: string;
  category: string | null;
  license?: string;
  version?: string;
  hasScripts: boolean;
  hasReferences: boolean;
  hasAssets: boolean;
  fileCount: number;
  mtime: string;
};

export type SkillDetail = SkillSummary & {
  frontmatter: Record<string, unknown>;
  body: string;
  raw: string;
  tree: FileNode[];
};

export type SkillsListResponse = {
  skills: SkillSummary[];
  categories: SkillCategory[];
  root: string;
  count: number;
};

export type FileContentResponse = {
  path: string;
  binary: boolean;
  size: number;
  truncated?: boolean;
  content: string | null;
};

export type TargetId = "agents" | "claude";

export type ProjectRecord = {
  path: string;
  name: string;
  addedAt: string;
};

export type ProjectsResponse = {
  projects: ProjectRecord[];
  lastProjectPath: string | null;
  home: string;
};

export type BrowseEntry = {
  name: string;
  path: string;
};

export type BrowseResponse = {
  path: string;
  parent: string | null;
  home: string;
  entries: BrowseEntry[];
};

export type LinkTargetStatus = {
  id: TargetId;
  label: string;
  relativeDir: string;
  path: string;
  exists: boolean;
  type?: "symlink" | "dir" | "file";
  target?: string;
  ours?: boolean;
  linked: boolean;
};

export type ProjectLinkStatus = {
  projectPath: string;
  projectName: string;
  missing: boolean;
  targets: LinkTargetStatus[];
};

export type SkillLinksResponse = {
  skillId: string;
  skillDir: string;
  projects: ProjectLinkStatus[];
};

export type TargetResult = {
  id: TargetId;
  status: "created" | "already" | "replaced" | "removed" | "skipped" | "error";
  error?: string;
  path: string;
};

export type MutateLinksResponse = {
  ok: boolean;
  results: TargetResult[];
  links: SkillLinksResponse;
};
