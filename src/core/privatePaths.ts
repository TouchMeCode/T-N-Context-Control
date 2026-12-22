/** Common private configuration must never enter a shared Skill or AI snapshot. */
export function isPrivatePath(file: string): boolean {
  const normalized = file.replace(/\\/g, "/");
  return /(?:^|\/)(?:\.git|node_modules|\.ai-memory|\.aws|\.ssh|\.env(?:\..*)?|\.npmrc|\.pypirc|\.netrc|_netrc|\.git-credentials|\.dockercfg|credentials(?:\..*)?|secrets(?:\..*)?)(?:\/|$)|\.(?:key|pem|pfx|p12)$/i.test(normalized);
}
