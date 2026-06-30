import { z } from "zod";

import { optionalText, requiredText } from "../master-data/validation.js";

export const categoryFormSchema = z.object({
  name: requiredText("Category name"),
  code: optionalText,
  parentId: optionalText
});

export type CategoryFormValues = z.infer<typeof categoryFormSchema>;
