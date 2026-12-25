import { Hono } from "hono";
import { ApiError } from "../../api-error.ts";
import {
  deleteQuestion,
  listQuestions,
  resolveQuestion,
} from "../../repositories/questions.ts";
import { questionResolveSchema, questionsQuerySchema } from "../../schemas.ts";
import type { BusinessEnv } from "../../types.ts";
import { body, idParam, query } from "../../validate.ts";

export const questions = new Hono<BusinessEnv>()
  .get("/", query(questionsQuerySchema), async (c) =>
    c.json(await listQuestions(c.get("business").id, c.req.valid("query").status)),
  )
  .post("/:id/resolve", idParam, body(questionResolveSchema), async (c) => {
    const { id } = c.req.valid("param");
    const { answer } = c.req.valid("json");
    if (!(await resolveQuestion(c.get("business").id, id, answer))) {
      throw new ApiError(404, "That question isn't here any more.");
    }
    return c.body(null, 204);
  })
  .delete("/:id", idParam, async (c) => {
    await deleteQuestion(c.get("business").id, c.req.valid("param").id);
    return c.body(null, 204);
  });
