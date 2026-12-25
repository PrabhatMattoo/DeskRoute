import { Hono } from "hono";
import { ApiError } from "../../api-error.ts";
import {
  deleteQuestion,
  editAnswer,
  listQuestions,
  resolveQuestion,
} from "../../repositories/questions.ts";
import {
  answerEditSchema,
  questionResolveSchema,
  questionsQuerySchema,
} from "../../schemas.ts";
import type { BusinessEnv } from "../../types.ts";
import { body, idParam, query } from "../../validate.ts";

const questionNotFound = () => new ApiError(404, "That question isn't here any more.");

export const questions = new Hono<BusinessEnv>()
  .get("/", query(questionsQuerySchema), async (c) =>
    c.json(await listQuestions(c.get("business").id, c.req.valid("query").status)),
  )
  .patch("/:id", idParam, body(answerEditSchema), async (c) => {
    const { id } = c.req.valid("param");
    const { answer } = c.req.valid("json");
    if (!(await editAnswer(c.get("business").id, id, answer))) {
      throw questionNotFound();
    }
    return c.body(null, 204);
  })
  .post("/:id/resolve", idParam, body(questionResolveSchema), async (c) => {
    const { id } = c.req.valid("param");
    const { answer } = c.req.valid("json");
    if (!(await resolveQuestion(c.get("business").id, id, answer))) {
      throw questionNotFound();
    }
    return c.body(null, 204);
  })
  .delete("/:id", idParam, async (c) => {
    await deleteQuestion(c.get("business").id, c.req.valid("param").id);
    return c.body(null, 204);
  });
