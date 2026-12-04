export const statuses = ['planning', 'writing', 'revising', 'complete'] as const;
export type Status = typeof statuses[number];
export type ProjectInput = { title: string; genre: string; tags: string[]; status: Status; targetWords: number; synopsis: string; authorName: string; ageRating: string; publicationStatus: 'draft' | 'ready' };
export type Project = ProjectInput & { id: string; wordCount: number; revision: number; createdAt: string; updatedAt: string };
export const statusLabels: Record<Status, string> = { planning: '規劃中', writing: '寫作中', revising: '修稿中', complete: '已完稿' };
