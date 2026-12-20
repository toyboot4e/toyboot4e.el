// A named group of a match: TypeScript wants `groups["name"]` and Biome wants `groups.name`, so the key is a variable
export function group(match: RegExpMatchArray | null | undefined, name: string): string | undefined {
  return match?.groups?.[name];
}
