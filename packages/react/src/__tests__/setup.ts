import { vi } from "vitest";

vi.mock("firebase/firestore", () => ({
  doc: vi.fn((_collectionRef: unknown, id: string) => ({
    id,
    path: `mock/${id}`,
  })),
  query: vi.fn(),
  queryEqual: vi.fn(),
  refEqual: vi.fn(),
  limit: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  documentId: vi.fn(),
  startAt: vi.fn(),
  endBefore: vi.fn(),
  onSnapshot: vi.fn(),
  getDoc: vi.fn(),
  getDocFromCache: vi.fn(),
  getDocFromServer: vi.fn(),
  getDocs: vi.fn(),
  getDocsFromCache: vi.fn(),
  getDocsFromServer: vi.fn(),
  setDoc: vi.fn().mockResolvedValue(undefined),
  deleteDoc: vi.fn().mockResolvedValue(undefined),
  updateDoc: vi.fn().mockResolvedValue(undefined),
}));
