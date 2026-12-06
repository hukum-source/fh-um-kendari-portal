type Visibility = { name_visible?: boolean | undefined; description_visible?: boolean | undefined };

export function brandVisibility(input: Visibility, previous: Visibility = {}) {
  return {
    name_visible: input.name_visible ?? previous.name_visible ?? false,
    description_visible: input.description_visible ?? previous.description_visible ?? false,
  };
}

export function brandText(identity: (Visibility & { name: string; description: string }) | null) {
  return {
    name: identity?.name_visible === true ? identity.name.trim() : "",
    description: identity?.description_visible === true ? identity.description.trim() : "",
  };
}
