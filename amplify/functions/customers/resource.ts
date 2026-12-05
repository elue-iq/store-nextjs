import { defineFunction } from "@aws-amplify/backend";

// Knowing our customers: the customer record made at sign-in, care answers, site activity,
// tags, and notifications to a group of customers (see handler.ts).
export const customers = defineFunction({
  name: "customers",
  resourceGroupName: "data",
  timeoutSeconds: 30,
  memoryMB: 512,
});
