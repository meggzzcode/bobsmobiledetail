export function validateCmsConfig(
  text: string,
  readJson: (path: string) => unknown,
): { errors: string[]; warnings: string[]; config?: any };
