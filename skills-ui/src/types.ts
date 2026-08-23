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
