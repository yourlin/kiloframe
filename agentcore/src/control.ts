// Relay channel from the studio: while a prompt stream is open, the studio does not send more requests to the same
// runtime session (AgentCore does not document concurrent invocations of one session). It puts permission answers and
// cancels as items in the studio's DynamoDB table instead, and the adapter polls them here.
//
// Item layout: the one DynamoRepo writes (server/src/repo/dynamo.ts, agentControl):
//   PK = AGENTCTL#<runtime session id>, SK = <zero-padded created_at>#<id>, kind, body_json, created_at, expiresAt
import { DeleteItemCommand, QueryCommand, type DynamoDBClient } from '@aws-sdk/client-dynamodb';

export interface ControlMessage {
  id: string;
  kind: string;
  body: any;
}

export interface ControlInbox {
  /** Every message for the runtime session, oldest first; they are removed */
  take(sessionKey: string): Promise<ControlMessage[]>;
}

export type DynamoSend = Pick<DynamoDBClient, 'send'>;

export class DynamoControlInbox implements ControlInbox {
  private readonly client: DynamoSend;
  private readonly table: string;
  constructor(client: DynamoSend, table: string) {
    this.client = client;
    this.table = table;
  }

  async take(sessionKey: string): Promise<ControlMessage[]> {
    const out: ControlMessage[] = [];
    let start: Record<string, any> | undefined;
    do {
      const r = await this.client.send(
        new QueryCommand({
          TableName: this.table,
          ConsistentRead: true,
          KeyConditionExpression: '#pk = :pk',
          ExpressionAttributeNames: { '#pk': 'PK' },
          ExpressionAttributeValues: { ':pk': { S: `AGENTCTL#${sessionKey}` } },
          ...(start ? { ExclusiveStartKey: start } : {}),
        }),
      );
      for (const it of r.Items ?? []) {
        await this.client.send(new DeleteItemCommand({ TableName: this.table, Key: { PK: it.PK, SK: it.SK } }));
        let body: unknown = null;
        try {
          body = JSON.parse(it.body_json?.S ?? 'null');
        } catch {
          /* a broken item is dropped */
        }
        out.push({ id: it.id?.S ?? '', kind: it.kind?.S ?? '', body });
      }
      start = r.LastEvaluatedKey;
    } while (start);
    return out;
  }
}
