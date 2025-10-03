import openapi from "@elysiajs/openapi";
import { Elysia, sse, t } from "elysia";

const message = t.Object({
  event: t.String(),
  data: t.Object({
    message: t.String(),
    timestamp: t.String(),
  }),
});
type message = typeof message.static

const app = new Elysia()
  .use(openapi())
  .get('/sse', async function* (): AsyncGenerator<message> {
    yield sse({
      event: 'message',
      data: {
        message: 'This is a message',
        timestamp: new Date().toISOString()
      },
    })
  }, {
    response: {
      200: message,
    },
  }
)
  .listen(3000);

console.log(
  `🦊 Elysia is running at ${app.server?.hostname}:${app.server?.port}`
);
