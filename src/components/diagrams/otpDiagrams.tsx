import { Arrow, Badge, Diagram, Flow, Node, Note, Panel, Panels } from './kit'

export function OtpArchitecture() {
  return (
    <Diagram
      title="Production OTP login architecture"
      subtitle="Auth owns the challenge · Notification owns P0 delivery · Redis owns abuse controls"
      label="OTP architecture. Client to gateway to Auth. Auth uses Redis for cooldown and send quotas, MongoDB for challenge truth and outbox, then Notification Service on priority P0 for email or SMS. Verify checks HMAC then atomically consumes. Locked challenges require an explicit resend."
    >
      <Panels cols={4}>
        <Panel title="1 · Edge">
          <Flow vertical>
            <Node title="Web / Mobile / Desktop">login · signup · reset</Node>
            <Arrow />
            <Node title="API Gateway / WAF" tone="warn">
              TLS · IP throttle · bots
            </Node>
          </Flow>
        </Panel>
        <Panel title="2 · Auth brain">
          <Flow vertical>
            <Node title="Auth Service" tone="accent">
              generate · verify · lock · consume
            </Node>
            <Arrow label="limits" />
            <Node title="Redis" tone="warn">
              cooldown · send quota
            </Node>
            <Arrow label="truth" />
            <Node title="MongoDB" tone="ok">
              challenge + outbox + account fails
            </Node>
          </Flow>
        </Panel>
        <Panel title="3 · Deliver">
          <Flow vertical>
            <Node title="Outbox dispatcher" tone="accent">
              after commit
            </Node>
            <Arrow />
            <Node title="Notification Service" tone="danger">
              priority P0
            </Node>
            <Arrow />
            <Badge tone="ok">Email · SMS · WhatsApp</Badge>
          </Flow>
        </Panel>
        <Panel title="4 · Verify">
          <Flow vertical>
            <Node title="HMAC check first" tone="accent">
              then atomic consume
            </Node>
            <Arrow />
            <Node title="3 fails → LOCKED" tone="danger">
              resend for new code
            </Node>
            <Arrow />
            <Node title="Session / JWT" tone="ok">
              idempotent completion
            </Node>
          </Flow>
        </Panel>
      </Panels>
      <Note>
        Wrong OTP increments attempts. Only Resend creates a new challenge. Provider retry keeps the same OTP.
      </Note>
    </Diagram>
  )
}

export function OtpRequestFlow() {
  return (
    <Diagram
      title="Request / Resend OTP"
      subtitle="Cooldown + send quota → new challenge → outbox → Notification P0"
      label="Request OTP flow. Check Redis cooldown and send quota. Generate challenge and OTP. Store HMAC and optional encrypted delivery copy. Mongo transaction invalidates prior active or locked challenge, inserts new challenge and outbox. API returns fast. Notification P0 delivers. Provider retries use the same OTP."
    >
      <Panels cols={3}>
        <Panel title="Protect">
          <Flow vertical>
            <Node title="Normalize email / phone" />
            <Arrow />
            <Node title="Resend cooldown" tone="warn">
              often ~30s (policy)
            </Node>
            <Arrow />
            <Node title="Send quota" tone="warn">
              e.g. 5 / hour
            </Node>
          </Flow>
        </Panel>
        <Panel title="Persist" tone="ok">
          <Flow vertical>
            <Node title="CSPRNG OTP + challengeId" tone="accent" />
            <Arrow />
            <Node title="HMAC in challenge" tone="ok">
              encrypt delivery copy
            </Node>
            <Arrow label="one transaction" />
            <Node title="challenge + outbox" tone="ok">
              replace prior ACTIVE/LOCKED
            </Node>
          </Flow>
        </Panel>
        <Panel title="Deliver">
          <Flow vertical>
            <Node title="Return challengeId" tone="ok">
              expiresIn · resendAfter
            </Node>
            <Arrow />
            <Node title="Notification P0" tone="danger">
              per channel
            </Node>
            <Arrow />
            <Node title="Provider retry = same OTP" tone="warn" />
          </Flow>
        </Panel>
      </Panels>
    </Diagram>
  )
}

export function OtpVerifyRace() {
  return (
    <Diagram
      title="Verify: attempts, lock, consume"
      subtitle="HMAC first · then atomic state change · never auto-send on wrong OTP"
      label="Verification paths. Wrong OTP atomically increments attemptsUsed. At max attempts status becomes LOCKED. Correct OTP after HMAC match atomically moves ACTIVE to CONSUMED. Concurrent correct submits: only one consume wins. Resend after lock creates a new challenge and marks the old one REPLACED."
    >
      <Panels>
        <Panel title="Wrong OTP (up to 3)" tone="danger">
          <Flow vertical>
            <Node title="HMAC mismatch" tone="danger" />
            <Arrow />
            <Node title="attemptsUsed += 1" tone="warn">
              same OTP still valid
            </Node>
            <Arrow />
            <Node title="At max → LOCKED" tone="danger">
              no auto new email
            </Node>
          </Flow>
        </Panel>
        <Panel title="Correct OTP" tone="ok">
          <Flow vertical>
            <Node title="HMAC match" tone="ok" />
            <Arrow />
            <Node title="ACTIVE → CONSUMED" tone="ok">
              modifiedCount must be 1
            </Node>
            <Arrow />
            <Node title="Idempotent session" tone="accent">
              survive crash after consume
            </Node>
          </Flow>
        </Panel>
      </Panels>
      <Note>Verification and generation are separate. Locked challenges only continue via Resend.</Note>
    </Diagram>
  )
}

export function OtpRedisKeys() {
  return (
    <Diagram
      title="Three limits + where state lives"
      subtitle="Attempts ≠ cooldown ≠ send quota"
      label="Three independent controls. Verification attempts live on the Mongo challenge. Resend cooldown and send quota live as Redis keys. Account-level failed attempts are durable in Mongo and must not reset when a new OTP is requested. Redis down fails closed for request and verify."
    >
      <Panels cols={3}>
        <Panel title="Per challenge (Mongo)" tone="ok">
          <Flow vertical>
            <Node title="attemptsUsed / maxAttempts" tone="accent" />
            <Node title="ACTIVE → LOCKED" tone="danger" />
            <Node title="ACTIVE → CONSUMED" tone="ok" />
            <Node title="Resend → REPLACED" tone="warn" />
          </Flow>
        </Panel>
        <Panel title="Redis keys" tone="warn">
          <Flow vertical>
            <Node title="otp:cooldown:…" mono>
              short TTL
            </Node>
            <Node title="otp:send:email|ip:…" mono>
              hourly counters
            </Node>
            <Node title="Not OTP authority" tone="danger">
              no plaintext OTP
            </Node>
          </Flow>
        </Panel>
        <Panel title="Account (Mongo)" tone="warn">
          <Flow vertical>
            <Node title="otp_account_attempts" tone="warn">
              survives new challenges
            </Node>
            <Node title="lockedUntil" tone="danger">
              progressive throttle
            </Node>
            <Node title="Resend must NOT reset" tone="danger" />
          </Flow>
        </Panel>
      </Panels>
    </Diagram>
  )
}
