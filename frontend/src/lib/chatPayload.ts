export interface ChatFile {
  id: string;
  type: 'image' | 'audio' | 'file';
  url: string;
  name: string;
  textContent?: string;
  rawBase64?: string;
  parseError?: string;
}

type Translate = (key: string, params?: Record<string,string | number>) => string;
type Author = { realName?: string | null; username?: string; role?: string } | null | undefined;

function buildUserInput(text: string, files: ChatFile[], translate: Translate): string {
  const textFiles = files.filter(f => f.type === 'file' && f.textContent);
  if (textFiles.length === 0) return text;
  const parts = textFiles.map(f => `${translate('revisions.upload',{name:f.name})}\n\`\`\`\n${f.textContent}\n\`\`\``);
  return parts.join('\n\n') + `\n\n${text || translate('revisions.analyze')}`;
}

/** Presence of the site context selects the homepage contract. The retained widget uses the legacy shape. */
export function chatPayload(user: Author, sessionId: string, text: string, files: ChatFile[],
  translate: Translate, site?: {visitor_id:string; language:string}) {
  const images = files.filter(f => f.type === 'image').map(f => f.url);
  const attachments = files.filter(f => site ? f.type === 'file' : f.type !== 'image')
    .map(f => ({type:'file' as const, name:f.name, ...(f.rawBase64 ? {base64:f.rawBase64} : {})}));
  return {
    user_input: buildUserInput(text, files, translate),
    session_id: sessionId,
    username: user?.realName || user?.username || '',
    original_input: text || (files.length ? translate('publicComp.viewAttachment') : ''),
    ...(site ?? { role: user?.role || '' }),
    ...(images.length ? {images} : {}),
    ...(attachments.length || (!site && files.length) ? {attachments} : {}),
  };
}
