import openapi from "@elysiajs/openapi";
import { Elysia, sse, t } from "elysia";

namespace Events {
  export const baseEvent = {
    event: t.String({
      description: "Descriptor for the event type",
    }),
    id: t.String({
      description: 'Unique event identifier for tracking and replay',
      examples: ['msg_123', 'evt_550e8400-e29b-41d4-a716'],
      format: 'uuid'
    }),
    retry: t.Optional(t.Integer({
      description: 'Reconnection time in milliseconds if connection drops',
      examples: [3000, 5000, 10000],
      minimum: 1000,
      default: 3000
    })),
    data: t.Object({}, { description: 'Payload for the event' })
  };

  // Heartbeat Event
  export const heartbeatPayload = t.Object({
    timestamp: t.String({
      format: 'date-time',
      description: 'ISO 8601 timestamp of when the heartbeat was sent',
      examples: ['2025-01-15T12:30:45.123Z', '2025-10-02T09:15:00.000Z'],
    }),
    interval: t.Optional(t.Integer({
      description: 'Heartbeat interval in milliseconds (time until next heartbeat)',
      examples: [20000, 30000],
      minimum: 1000,
      default: 20000
    }))
  }, {
    title: 'Heartbeat Event Data',
    description: 'Keep-alive ping to maintain SSE connection'
  })
  export type heartbeatPayload = typeof heartbeatPayload.static

  export const heartbeatEvent = t.Object({
    ...baseEvent,
    event: t.Literal('heartbeat'),
    data: heartbeatPayload
  }, { title: 'SSE Heartbeat Event', $id: 'heartbeatEvent' })
  export type heartbeatEvent = typeof heartbeatEvent.static

  // Message Event
  export const messagePayload = t.Object({
    message: t.String({
      description: 'Message content',
      examples: ['Hello, world!', 'This is a test message'],
    }),
    timestamp: t.String({
      format: 'date-time',
      description: 'ISO 8601 timestamp of when the message was sent',
      examples: ['2025-01-15T12:30:45.123Z', '2025-10-02T09:15:00.000Z'],
    }),
  }, { title: 'Message Event Data', description: 'Standard SSE message payload' })
  export type messagePayload = typeof messagePayload.static

  export const messageEvent = t.Object({
    ...baseEvent,
    event: t.Literal('message'),
    data: messagePayload
  }, { title: 'SSE Message Event', $id: 'messageEvent' })
  export type messageEvent = typeof messageEvent.static

  // Error Event
  export const errorPayload = t.Object({
    error: t.String({
      description: 'Error message',
      examples: ['Connection timeout', 'Server error'],
    }),
  }, { title: 'Error Event Data', description: 'Standard SSE error payload' })
  export type errorPayload = typeof errorPayload.static

  export const errorEvent = t.Object({
    ...baseEvent,
    event: t.Literal('error'),
    data: errorPayload
  }, { title: 'SSE Error Event', $id: 'errorEvent' })
  export type errorEvent = typeof errorEvent.static

  // Union type for TypeScript only (do not register as a model)
  export const sseEvent = t.Union([
    messageEvent,
    heartbeatEvent,
    errorEvent
  ], {
    title: 'SSE Event',
    description: 'Server-Sent Events payload (union)'
  })
  export type sseEvent = typeof sseEvent.static
}

export const EventModels = new Elysia().model({
  heartbeatEvent: Events.heartbeatEvent,
  messageEvent: Events.messageEvent,
  errorEvent: Events.errorEvent
})

// export const UnionEvent = new Elysia().model({ // <-- not working properly, produces invalid openapi schema
//   sseEvent: t.Union([
//     EventModels.Ref('messageEvent'),
//     EventModels.Ref('heartbeatEvent'),
//     EventModels.Ref('errorEvent')
//   ])
// })

export async function *randomEventLoop () {
  while (true) {
    const events = ['message', 'heartbeat', 'error'] as const
    const event = events[Math.floor(Math.random() * events.length)]
    
    switch (event) {
      case 'message':
        yield sse({
          id: crypto.randomUUID(),
          event: 'message',
          data: {
            message: 'This is a message',
            timestamp: new Date().toISOString()
          },
        })
        break
      case 'heartbeat':
        yield sse({
          id: crypto.randomUUID(),
          event: 'heartbeat',
          data: {
            timestamp: new Date().toISOString()
          },
        })
        break
      case 'error':
        yield sse({
          id: crypto.randomUUID(),
          event: 'error',
          data: {
            error: 'This is an error',
            timestamp: new Date().toISOString()
          },
        })
        break
    }

    await new Promise(resolve => setTimeout(resolve, 1000)) // 5 seconds
  }
}

const app = new Elysia()
  .use(openapi())
  .use(EventModels)
  .get('/sse', async function* (): AsyncGenerator<Events.sseEvent> { // <-- Here's the problem
    yield *randomEventLoop()
  }, {
    // response: {
    //   200: message, // <-- If I remove this, the error goes away, but I have no openapi documentation for this endpoint
    // },
    detail: {
      responses: {
        200: {
          description: 'Success',
          content: {
            'text/event-stream': {
                schema: {
                  oneOf: [ // <-- By default union produces anyOf, so we need to reassamble it to oneOf
                    { $ref: 'messageEvent' }, // <-- Only this type of references is working properly, if we prefix them with #/components/schemas/ it produces invalid openapi schema
                    { $ref: 'heartbeatEvent' },
                    { $ref: 'errorEvent' }
                  ],
                  discriminator: {
                    propertyName: 'event',
                    mapping: {
                      'message': 'messageEvent',
                      'heartbeat': 'heartbeatEvent',
                      'error': 'errorEvent'
                    }
                  }
                }
              }
          }
        }
      }
    }
  }
)
  .listen(3000);

console.log(
  `🦊 Elysia is running at ${app.server?.hostname}:${app.server?.port}`
);
