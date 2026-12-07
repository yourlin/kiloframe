// Not a test: makes the repository's table on a DynamoDB Local (same keys as deploy/cdk), for the optional run of
// repo-contract.test.ts. tsx test/mk-local-table.ts <endpoint> <table>
import { CreateTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb';

const [endpoint, table] = process.argv.slice(2);
const client = new DynamoDBClient({ endpoint, region: 'local', credentials: { accessKeyId: 'local', secretAccessKey: 'local' } });
const attrs = ['PK', 'SK', 'GSI1PK', 'GSI1SK', 'GSI2PK', 'GSI2SK', 'GSI3PK', 'GSI3SK'];
await client.send(
  new CreateTableCommand({
    TableName: table,
    BillingMode: 'PAY_PER_REQUEST',
    AttributeDefinitions: attrs.map((AttributeName) => ({ AttributeName, AttributeType: 'S' })),
    KeySchema: [
      { AttributeName: 'PK', KeyType: 'HASH' },
      { AttributeName: 'SK', KeyType: 'RANGE' },
    ],
    GlobalSecondaryIndexes: [1, 2, 3].map((i) => ({
      IndexName: `GSI${i}`,
      KeySchema: [
        { AttributeName: `GSI${i}PK`, KeyType: 'HASH' },
        { AttributeName: `GSI${i}SK`, KeyType: 'RANGE' },
      ],
      Projection: { ProjectionType: 'ALL' },
    })),
  }),
);
console.log(`table ${table} ready at ${endpoint}`);
