export const projectRequestDetails = (description: string) => {
  const sections = description
    .split(/\n\s*\n/)
    .map((section) => section.trim())
    .filter(Boolean)
  const services = sections.find((section) =>
    section.startsWith("Services requested:"),
  )

  return {
    services: services?.replace(/^Services requested:\s*/, "") ?? "",
    summary: sections
      .filter((section) => section !== services)
      .map((section) => section.replace(/^Project goals:\s*/, ""))
      .join("\n\n"),
  }
}
