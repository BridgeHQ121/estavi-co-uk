export const SITE_URL = 'https://estavi.co.uk';
export const SITE_HOST = 'estavi.co.uk';
export const SITE_NAME = 'Estavi Workshop';
export const AUTHOR_NAME = 'Sina Estavi';
export const PERSON_ID = 'https://sinaestavi.com/#person';
export const REPO_URL = 'https://github.com/BridgeHQ121/estavi-co-uk';
export const LICENSE_URL = 'https://github.com/BridgeHQ121/estavi-co-uk/blob/main/LICENSE';
export const LAUNCH_DATE = '2026-12-04';

/** The only official profiles. Do not add others without the owner's approval. */
export const PROFILES = [
  { id: 'site', label: 'sinaestavi.com', url: 'https://sinaestavi.com/' },
  { id: 'monograph', label: 'estavi.uk', url: 'https://estavi.uk/' },
  { id: 'uk', label: 'sinaestavi.co.uk', url: 'https://sinaestavi.co.uk/' },
  { id: 'repo', label: 'GitHub · estavi-co-uk', url: REPO_URL },
  { id: 'github', label: 'GitHub', url: 'https://github.com/SinaEstavi' },
  { id: 'linkedin', label: 'LinkedIn', url: 'https://www.linkedin.com/in/sina-estavi-56642663' },
  { id: 'x', label: 'X', url: 'https://x.com/SinaEstavi' },
  { id: 'youtube', label: 'YouTube', url: 'https://www.youtube.com/@SinaEstavi121' },
] as const;

export const SAME_AS: string[] = PROFILES.filter((p) => p.id !== 'repo').map((p) => p.url);

export function absoluteUrl(path: string): string {
  return new URL(path, SITE_URL).href;
}
