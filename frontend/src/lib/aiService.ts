import aiApi from './aiApi';
import type {
  SessionOut,
  SessionHistoryOut,
  SessionCreateRequest,
  ConfigOut,
  ConfigUpdateRequest,
  StatusOut,
  StatsOut,
  TokenLogEntryOut,
  MemorySearchOut,
  MemoryFileListOut,
  MemoryFileContentOut,
  MemoryFileSaveRequest,
  PromptConfigOut,
  PromptConfigSaveRequest,
  SuggestionsGenerateRequest,
  SuggestionsGenerateOut,
  ModelConfigOut,
  ModelConfigSaveRequest,
  KnowledgeBaseOut,
  KnowledgeBaseCreateRequest,
  KnowledgeBaseUpdateRequest,
  KnowledgeBaseListOut,
  KnowledgeDocumentOut,
  KnowledgeDocumentListOut,
  KnowledgeSearchRequest,
  KnowledgeSearchOut,
  KnowledgeProcessOut,
  KnowledgeReembedOut,
  RagConfigOut,
  RagConfigUpdateRequest,
} from '@/types';

export const aiService = {
  sessions: {
    list: () =>
      aiApi.get<SessionOut[], SessionOut[]>('/sessions'),
    create: (data?: SessionCreateRequest) =>
      aiApi.post<unknown, SessionOut>('/sessions', data || {}),
    simulate: (question: string) =>
      aiApi.post<unknown, import('./chatHistory').Decision>('/sessions/review/simulate', { question }),
    review: (sessionId: string) =>
      aiApi.post<SessionHistoryOut, SessionHistoryOut>('/sessions/review', { session_id: sessionId }),
    history: (sessionId: string) =>
      aiApi.post<unknown, SessionHistoryOut>('/sessions/history', { session_id: sessionId }),
    delete: (sessionId: string) =>
      aiApi.post<unknown, StatusOut>('/sessions/remove', { session_id: sessionId }),
  },

  config: {
    get: () =>
      aiApi.get<unknown, ConfigOut>('/config'),
    update: (data: ConfigUpdateRequest) =>
      aiApi.post<unknown, StatusOut>('/config', data),
  },

  models: {
    list: () =>
      aiApi.get<unknown, string[]>('/models'),
  },

  memory: {
    search: (keyword: string, username: string) =>
      aiApi.post<unknown, MemorySearchOut>('/memory/search', { keyword, username }),
    clear: () =>
      aiApi.delete<unknown, StatusOut>('/memory'),
    listFiles: () =>
      aiApi.get<unknown, MemoryFileListOut>('/memory/files'),
    getFile: (username: string, filename: string = 'MEMORY.md', role: string = '') =>
      aiApi.post<unknown, MemoryFileContentOut>('/memory/file/read', { username, filename, role }),
    saveFile: (username: string, data: MemoryFileSaveRequest, filename: string = 'MEMORY.md', role: string = '') =>
      aiApi.post<unknown, StatusOut>('/memory/file/save', { ...data, username, filename, role }),
  },

  stats: {
    get: (sessionId?: string) =>
      aiApi.post<unknown, StatsOut>('/stats', { session_id: sessionId }),
    tokenLogs: () =>
      aiApi.get<unknown, TokenLogEntryOut[]>('/token/logs'),
  },

  health: () =>
    aiApi.get<unknown, StatusOut>('/health'),

  promptConfig: {
    admin: () =>
      aiApi.get<PromptConfigOut, PromptConfigOut>('/prompt-config/admin'),

    get: () =>
      aiApi.get<unknown, PromptConfigOut>('/prompt-config'),
    save: (data: PromptConfigSaveRequest) =>
      aiApi.post<unknown, StatusOut>('/prompt-config', data),
    generateSuggestions: (data: SuggestionsGenerateRequest) =>
      aiApi.post<unknown, SuggestionsGenerateOut>('/prompt-config/suggestions/generate', data),
  },

  modelConfig: {
    get: () =>
      aiApi.get<unknown, ModelConfigOut>('/model-config'),
    save: (data: ModelConfigSaveRequest) =>
      aiApi.post<unknown, StatusOut>('/model-config', data),
    test: (modelType: string) =>
      aiApi.post<unknown, { success: boolean; model_type: string; message: string; latency_ms: number }>('/model-config/test', { model_type: modelType }),
  },

  knowledge: {
    listKbs: () =>
      aiApi.get<unknown, KnowledgeBaseListOut>('/knowledge-bases'),
    getKb: (id: number) =>
      aiApi.get<unknown, KnowledgeBaseOut>(`/knowledge-bases/${id}`),
    createKb: (data: KnowledgeBaseCreateRequest) =>
      aiApi.post<unknown, KnowledgeBaseOut>('/knowledge-bases', data),
    updateKb: (id: number, data: KnowledgeBaseUpdateRequest) =>
      aiApi.put<unknown, KnowledgeBaseOut>(`/knowledge-bases/${id}`, data),
    deleteKb: (id: number) =>
      aiApi.delete<unknown, StatusOut>(`/knowledge-bases/${id}`),
    listDocuments: (kbId: number) =>
      aiApi.get<unknown, KnowledgeDocumentListOut>(`/knowledge-bases/${kbId}/documents`),
    uploadDocument: (kbId: number, formData: FormData) =>
      aiApi.post<unknown, KnowledgeDocumentOut>(`/knowledge-bases/${kbId}/documents/upload`, formData),
    deleteDocument: (docId: number) =>
      aiApi.delete<unknown, StatusOut>(`/documents/${docId}`),
    reprocess: (docId: number) =>
      aiApi.post<unknown, KnowledgeProcessOut>(`/documents/${docId}/process`),
    search: (data: KnowledgeSearchRequest) =>
      aiApi.post<unknown, KnowledgeSearchOut>('/knowledge/search', data),
    reembed: (kbId?: number) =>
      aiApi.post<unknown, KnowledgeReembedOut>('/knowledge/reembed', { kb_id: kbId }),
  },

  ragConfig: {
    get: () =>
      aiApi.get<unknown, RagConfigOut>('/rag-config'),
    update: (data: RagConfigUpdateRequest) =>
      aiApi.post<unknown, StatusOut>('/rag-config', data),
  },
};

export default aiService;
