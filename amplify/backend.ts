import { defineBackend } from "@aws-amplify/backend";
import { PolicyStatement } from "aws-cdk-lib/aws-iam";
import { RemovalPolicy, Stack } from "aws-cdk-lib";
import { AttributeType, BillingMode, Table } from "aws-cdk-lib/aws-dynamodb";
import { auth } from "./auth/resource";
import { data } from "./data/resource";
import { placeOrder } from "./functions/place-order/resource";
import { modon } from "./functions/modon/resource";
import { boxy } from "./functions/boxy/resource";
import { eatix } from "./functions/eatix/resource";
import { dispatch } from "./functions/dispatch/resource";
import { submitReview } from "./functions/submit-review/resource";
import { courierApp } from "./functions/courier-app/resource";
import { igOrder } from "./functions/ig-order/resource";
import { customers } from "./functions/customers/resource";
import { FunctionUrlAuthType } from "aws-cdk-lib/aws-lambda";

import { createAuthChallenge } from "./auth/create-auth-challenge/resource";
import { verifyAuthChallenge } from "./auth/verify-auth-challenge/resource";
import { CfnFunction, EventSourceMapping, FilterCriteria, FilterRule, StartingPosition } from "aws-cdk-lib/aws-lambda";
import { Policy } from "aws-cdk-lib/aws-iam";
import { storage } from "./storage/resource";
import { AllowedMethods, CachePolicy, Distribution, ViewerProtocolPolicy } from "aws-cdk-lib/aws-cloudfront";
import { S3BucketOrigin } from "aws-cdk-lib/aws-cloudfront-origins";

const backend = defineBackend({ auth, data, placeOrder, modon, boxy, eatix, dispatch, submitReview, courierApp, igOrder, customers, createAuthChallenge, verifyAuthChallenge, storage });

// Which copy this is: "amplify" = the live site; anything else (dev) is a test
// copy that never sends real Modon orders or Telegram messages.
const stage = process.env.AWS_BRANCH ?? "sandbox";
backend.placeOrder.addEnvironment("STAGE", stage);
backend.modon.addEnvironment("STAGE", stage);
backend.boxy.addEnvironment("STAGE", stage);
backend.eatix.addEnvironment("STAGE", stage);
backend.dispatch.addEnvironment("STAGE", stage);
backend.igOrder.addEnvironment("STAGE", stage);
backend.submitReview.addEnvironment("STAGE", stage);
backend.customers.addEnvironment("STAGE", stage);

// Login settings for the website's Cognito app client:
// - only the WhatsApp-code sign-in (custom auth) plus token refresh
// - 5 minutes to enter a code
// - customers stay logged in for 180 days on the same phone
const { cfnUserPoolClient } = backend.auth.resources.cfnResources;
cfnUserPoolClient.explicitAuthFlows = ["ALLOW_CUSTOM_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"];
cfnUserPoolClient.authSessionValidity = 5;
cfnUserPoolClient.accessTokenValidity = 60;
cfnUserPoolClient.idTokenValidity = 60;
cfnUserPoolClient.refreshTokenValidity = 180;
cfnUserPoolClient.tokenValidityUnits = { accessToken: "minutes", idToken: "minutes", refreshToken: "days" };

// placeOrder reads the logged-in customer's WhatsApp number from Cognito, and
// finds a customer's account by number when the team places an order for them.
const userPool = backend.auth.resources.userPool;
backend.placeOrder.addEnvironment("USER_POOL_ID", userPool.userPoolId);
backend.placeOrder.resources.lambda.addToRolePolicy(
  new PolicyStatement({ actions: ["cognito-idp:AdminGetUser", "cognito-idp:ListUsers", "cognito-idp:AdminCreateUser", "cognito-idp:AdminSetUserPassword"], resources: [userPool.userPoolArn] }),
);

// Meta Conversions API: the access token is a secret kept in Amplify's secret store
// (Hosting > Secrets > META_CAPI_TOKEN). placeOrder reads it at runtime (its name comes from AMPLIFY_SSM_ENV_CONFIG: one more environment variable would exceed Lambda's 4 KB limit on live), so a missing token
// never breaks a deploy or an order: purchases are simply not sent to Meta until it is set.
const capiTokenParam = `/amplify/shared/${process.env.AWS_APP_ID ?? "unknown"}/META_CAPI_TOKEN`;
backend.placeOrder.resources.lambda.addToRolePolicy(
  new PolicyStatement({ actions: ["ssm:GetParameter"], resources: [`arn:aws:ssm:${Stack.of(backend.placeOrder.resources.lambda).region}:${Stack.of(backend.placeOrder.resources.lambda).account}:parameter${capiTokenParam}`] }),
);

// Team notifications (web push, lib/push.ts): the private key is the secret VAPID_PRIVATE_KEY
// (Hosting > Secrets), read the same way at runtime: until it is set, nothing is sent.
const vapidKeyParam = `/amplify/shared/${process.env.AWS_APP_ID ?? "unknown"}/VAPID_PRIVATE_KEY`;
for (const fn of [backend.placeOrder, backend.submitReview, backend.customers]) {
  fn.resources.lambda.addToRolePolicy(
    new PolicyStatement({ actions: ["ssm:GetParameter"], resources: [`arn:aws:ssm:${Stack.of(fn.resources.lambda).region}:${Stack.of(fn.resources.lambda).account}:parameter${vapidKeyParam}`] }),
  );
}

// customers sends notifications to groups of customers: the same VAPID key (it has no secrets of
// its own, so the key's name is given here).
backend.customers.addEnvironment("VAPID_KEY_PARAM", vapidKeyParam);

// The iPhone app from the App Store (mobile/): its notifications go through Apple (APNs) with the
// secret APNS_KEY (JSON: keyId, teamId, p8), read the same way at runtime (place-order/apns.ts).
// Until it is set, the iPhone app gets no notifications and nothing else changes.
const apnsKeyParam = `/amplify/shared/${process.env.AWS_APP_ID ?? "unknown"}/APNS_KEY`;
for (const fn of [backend.placeOrder, backend.submitReview, backend.customers]) {
  fn.resources.lambda.addToRolePolicy(
    new PolicyStatement({ actions: ["ssm:GetParameter"], resources: [`arn:aws:ssm:${Stack.of(fn.resources.lambda).region}:${Stack.of(fn.resources.lambda).account}:parameter${apnsKeyParam}`] }),
  );
}
backend.customers.addEnvironment("APNS_KEY_PARAM", apnsKeyParam);

// The Android app from Google Play (native/): its notifications go through Google (FCM) with the
// secret FCM_KEY (the Firebase service account file), read at runtime from the same folder
// (place-order/fcm.ts; its name is derived from APNS_KEY's: no extra variable). Until it is set,
// the Android app gets no notifications and nothing else changes.
const fcmKeyParam = `/amplify/shared/${process.env.AWS_APP_ID ?? "unknown"}/FCM_KEY`;
for (const fn of [backend.placeOrder, backend.submitReview, backend.customers]) {
  fn.resources.lambda.addToRolePolicy(
    new PolicyStatement({ actions: ["ssm:GetParameter"], resources: [`arn:aws:ssm:${Stack.of(fn.resources.lambda).region}:${Stack.of(fn.resources.lambda).account}:parameter${fcmKeyParam}`] }),
  );
}

// customers reads the signed-in customer's WhatsApp number from the login record.
backend.customers.addEnvironment("USER_POOL_ID", userPool.userPoolId);
backend.customers.resources.lambda.addToRolePolicy(
  // AdminDeleteUser: the customer deleting their own account (deleteMyAccount).
  new PolicyStatement({ actions: ["cognito-idp:AdminGetUser", "cognito-idp:AdminDeleteUser"], resources: [userPool.userPoolArn] }),
);

// An order's status changes (confirmed, on the way, delivered, cancelled): the customer's phones get
// a notification (customers/handler.ts, orderStatusPushes), from the Order table's change stream.
const orderTable = backend.data.resources.tables["Order"];
const orderStreamPolicy = new Policy(Stack.of(orderTable), "OrderStatusPushStreamPolicy", {
  statements: [
    new PolicyStatement({
      actions: ["dynamodb:DescribeStream", "dynamodb:GetRecords", "dynamodb:GetShardIterator", "dynamodb:ListStreams"],
      resources: ["*"],
    }),
  ],
});
backend.customers.resources.lambda.role?.attachInlinePolicy(orderStreamPolicy);
const orderStatusMapping = new EventSourceMapping(Stack.of(orderTable), "OrderStatusPushMapping", {
  target: backend.customers.resources.lambda,
  eventSourceArn: orderTable.tableStreamArn,
  startingPosition: StartingPosition.LATEST,
  batchSize: 10,
  retryAttempts: 1,
  filters: [FilterCriteria.filter({ eventName: FilterRule.isEqual("MODIFY") })],
});
orderStatusMapping.node.addDependency(orderStreamPolicy);

// courierApp reads the courier's WhatsApp number from the login record.
backend.courierApp.addEnvironment("USER_POOL_ID", userPool.userPoolId);
backend.courierApp.resources.lambda.addToRolePolicy(
  new PolicyStatement({ actions: ["cognito-idp:AdminGetUser"], resources: [userPool.userPoolArn] }),
);

// Sequential order numbers (EL-0001, EL-0002, ...): one counter row, increased
// atomically by placeOrder. Kept even if the backend is ever removed.
const counters = new Table(Stack.of(backend.placeOrder.resources.lambda), "OrderCounters", {
  partitionKey: { name: "id", type: AttributeType.STRING },
  billingMode: BillingMode.PAY_PER_REQUEST,
  removalPolicy: RemovalPolicy.RETAIN,
});
counters.grantReadWriteData(backend.placeOrder.resources.lambda);
backend.placeOrder.addEnvironment("COUNTERS_TABLE", counters.tableName);

// Qi Card: Qi's signed payment notification arrives at placeOrder's own public address
// (checked by signature in the function). The function finds its own address at runtime.
const placeOrderUrl = backend.placeOrder.resources.lambda.addFunctionUrl({ authType: FunctionUrlAuthType.NONE });
backend.addOutput({ custom: { qiNotificationUrl: placeOrderUrl.url } });
backend.placeOrder.resources.lambda.addToRolePolicy(
  new PolicyStatement({ actions: ["lambda:GetFunctionUrlConfig"], resources: ["*"] }),
);

// Instagram DM orders (ManyChat): a public address checked by a secret header. It
// calls placeOrder as the team, and uses the counters table for its duplicate guard.
counters.grantReadWriteData(backend.igOrder.resources.lambda);
backend.igOrder.addEnvironment("COUNTERS_TABLE", counters.tableName);
backend.placeOrder.resources.lambda.grantInvoke(backend.igOrder.resources.lambda);
backend.igOrder.addEnvironment("PLACE_ORDER_FUNCTION", backend.placeOrder.resources.lambda.functionName);
const igOrderUrl = backend.igOrder.resources.lambda.addFunctionUrl({ authType: FunctionUrlAuthType.NONE });
backend.addOutput({ custom: { igOrderUrl: igOrderUrl.url } });

// Modon's status-update webhook: a public address (Modon can't log in), checked
// by a secret header in the function. Give Modon this address and the header.
const modonUrl = backend.modon.resources.lambda.addFunctionUrl({ authType: FunctionUrlAuthType.NONE });
backend.addOutput({ custom: { modonWebhookUrl: modonUrl.url } });

// Boxy's notification webhook: a public address (Boxy can't log in), checked by a
// secret header in the function. Give Boxy this address and the header.
const boxyUrl = backend.boxy.resources.lambda.addFunctionUrl({ authType: FunctionUrlAuthType.NONE });
backend.addOutput({ custom: { boxyWebhookUrl: boxyUrl.url } });

// Login abuse limits (see amplify/auth/limits.ts): counters that expire by themselves.
const limits = new Table(Stack.of(backend.createAuthChallenge.resources.lambda), "LoginLimits", {
  partitionKey: { name: "id", type: AttributeType.STRING },
  billingMode: BillingMode.PAY_PER_REQUEST,
  timeToLiveAttribute: "expires",
  removalPolicy: RemovalPolicy.DESTROY,
});
for (const fn of [backend.createAuthChallenge, backend.verifyAuthChallenge]) {
  limits.grantReadWriteData(fn.resources.lambda);
  fn.addEnvironment("LIMITS_TABLE", limits.tableName);
}

// Cost ceiling under attack: each function may run at most this many copies at
// once. Normal traffic is far below; a flood gets slowed instead of billed.
const ceilings: [typeof backend.placeOrder, number][] = [
  [backend.placeOrder, 10],
  [backend.modon, 5],
  [backend.boxy, 5],
  [backend.eatix, 3],
  [backend.dispatch, 3],
  [backend.submitReview, 5],
  [backend.courierApp, 5],
  [backend.igOrder, 3],
  [backend.createAuthChallenge, 10],
  [backend.verifyAuthChallenge, 10],
];
for (const [fn, max] of ceilings) {
  (fn.resources.lambda.node.defaultChild as CfnFunction).reservedConcurrentExecutions = max;
}

// Product photos (/admin «المنتجات» uploads to products/* in the storage bucket): served to
// everyone through a CDN, so the bucket itself stays private. The CDN's address goes in
// amplify_outputs.json (custom.photosUrl); /admin saves full photo URLs with it.
const photosBucket = backend.storage.resources.bucket;
const photosCdn = new Distribution(Stack.of(photosBucket), "PhotosCdn", {
  comment: `ELUE product photos (${stage})`,
  defaultBehavior: {
    origin: S3BucketOrigin.withOriginAccessControl(photosBucket),
    viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
    allowedMethods: AllowedMethods.ALLOW_GET_HEAD,
    cachePolicy: CachePolicy.CACHING_OPTIMIZED,
  },
});
backend.addOutput({ custom: { photosUrl: `https://${photosCdn.distributionDomainName}` } });

// Data safety: every data table keeps 35 days of point-in-time backups (any second can be
// restored) and can't be deleted by accident (a deploy or a console click is refused).
for (const table of Object.values(backend.data.resources.cfnResources.amplifyDynamoDbTables)) {
  table.pointInTimeRecoveryEnabled = true;
  table.deletionProtectionEnabled = true;
}
