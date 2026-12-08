import{n as e}from"./index-a21NbMbd.js";import{a as t,c as n,i as r,l as i,n as a,o,r as s,s as c,t as l}from"./kit-ifCxJcYK.js";var u=e();function d(){return(0,u.jsx)(s,{title:`What happened? vs which request caused it?`,label:`Node-02 is offline. Finding the error is easy: the Node.js stack trace shows a database connection error. Finding which of the hundreds of requests that hit node-02 triggered it is hard without request context.`,children:(0,u.jsxs)(i,{children:[(0,u.jsxs)(n,{title:`1. Error found — easy`,tone:`ok`,children:[(0,u.jsx)(t,{children:`Error: connect ECONNREFUSED 10.0.3.12:5432
    at TCPConnectWrap.afterConnect (node:net:1607:16)
    at createAccount (/app/src/onboarding/service.js:42:18)
    at onboardingHandler (/app/src/onboarding/routes.js:87:11)`}),(0,u.jsx)(c,{tone:`ok`,children:`The stack trace tells you what broke inside the process.`})]}),(0,u.jsxs)(n,{title:`2. Which request? — hard`,tone:`danger`,children:[(0,u.jsxs)(r,{children:[(0,u.jsxs)(`div`,{className:`dg-stack`,children:[(0,u.jsx)(a,{children:`request #1201`}),(0,u.jsx)(a,{children:`request #1202`}),(0,u.jsx)(a,{children:`…`}),(0,u.jsx)(a,{children:`request #1300`})]}),(0,u.jsx)(l,{}),(0,u.jsx)(o,{title:`node-02`,tone:`danger`,children:`OFFLINE`})]}),(0,u.jsx)(c,{tone:`danger`,children:`Hundreds of requests hit the node. Which one triggered the failure?`})]})]})})}function f(){return(0,u.jsx)(s,{title:`Text logs vs a structured event`,label:`On the left, unstructured text logs repeat lines like onboarding started and something went wrong with no request context. On the right, one structured JSON event carries node, correlationId req-123, processId process-456, event request.finished, statusCode 500 and an error object with message and code, so it can be searched by any field.`,children:(0,u.jsxs)(i,{children:[(0,u.jsxs)(n,{title:`Text logs — noisy, hard to filter`,tone:`danger`,children:[(0,u.jsx)(t,{children:`14:30:01 Onboarding started
14:30:01 Onboarding started
14:30:02 Validating user
14:30:02 Something went wrong
14:30:02 Onboarding started
14:30:03 Something went wrong
14:30:03 Onboarding failed
14:30:04 Onboarding started
...`}),(0,u.jsx)(c,{children:`Which line belongs to the customer who called support?`})]}),(0,u.jsxs)(n,{title:`Structured event — searchable`,tone:`ok`,children:[(0,u.jsx)(t,{children:`{
  "timestamp": "2026-08-07T14:30:02.481Z",
  "level": "error",
  "node": "node-02",
  "correlationId": "req-123",
  "processId": "process-456",
  "event": "request.finished",
  "statusCode": 500,
  "error": {
    "message": "Database connection failed",
    "code": "DB_CONNECTION_ERROR"
  }
}`}),(0,u.jsx)(c,{tone:`ok`,children:`Query correlationId=req-123 and the whole story comes back.`})]})]})})}function p(){return(0,u.jsxs)(s,{title:`Silence is a clue`,label:`Request req-123 logs request.incoming, then database.query.failed 333 milliseconds later, and request.finished never arrives. Below, logs flow from the app through Pino as JSON, to a collector such as Grafana Alloy, into Loki, and are explored and alerted on in Grafana.`,children:[(0,u.jsxs)(r,{children:[(0,u.jsxs)(o,{title:`1 · request.incoming`,tone:`ok`,mono:!0,children:[`correlationId: req-123`,(0,u.jsx)(`br`,{}),`POST /api/onboarding/:userId`,(0,u.jsx)(`br`,{}),`t₀`]}),(0,u.jsx)(l,{}),(0,u.jsxs)(o,{title:`2 · database.query.failed`,tone:`danger`,mono:!0,children:[`correlationId: req-123`,(0,u.jsx)(`br`,{}),`DB_CONNECTION_ERROR`,(0,u.jsx)(`br`,{}),`t₀ + 333 ms`]}),(0,u.jsx)(l,{tone:`danger`}),(0,u.jsxs)(o,{title:`3 · request.finished`,tone:`muted`,mono:!0,children:[`MISSING`,(0,u.jsx)(`br`,{}),`no finish log for req-123`,(0,u.jsx)(`br`,{}),`t₀ + ???`]})]}),(0,u.jsx)(c,{tone:`warn`,children:`The missing finish event marks where the story stopped: crash, kill, or unhandled error.`}),(0,u.jsxs)(r,{children:[(0,u.jsx)(o,{title:`App`,children:`emits events`}),(0,u.jsx)(l,{}),(0,u.jsx)(o,{title:`Pino`,children:`structured JSON`}),(0,u.jsx)(l,{}),(0,u.jsx)(o,{title:`Alloy`,children:`collector / shipper`}),(0,u.jsx)(l,{}),(0,u.jsx)(o,{title:`Loki`,children:`stores logs`}),(0,u.jsx)(l,{}),(0,u.jsx)(o,{title:`Grafana`,tone:`accent`,children:`search · dashboards · alerts`})]})]})}export{d as IncidentWhatHappened,p as RequestLifecycle,f as UnstructuredVsStructured};