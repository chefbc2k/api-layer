import { describe, expect, it } from "vitest";

import httpEndpointRegistryJson from "../../../../generated/manifests/http-endpoint-registry.json";
import rpcMethodRegistryJson from "../../../../generated/manifests/rpc-method-registry.json";
import apiSurfaceJson from "../../../../reviewed/reviewed-api-surface.json";
import writeInvariantsJson from "../../../../reviewed/reviewed-write-invariants.json";

const methodKey = "AccessControlFacet.setPaused";

describe("AccessControl pause route exclusion safety", () => {
  it("keeps the ABI method inventoried while omitting its failing direct HTTP command", () => {
    expect(rpcMethodRegistryJson.methods).toHaveProperty(methodKey);
    expect(httpEndpointRegistryJson.methods).not.toHaveProperty(methodKey);
    expect(apiSurfaceJson.methods).not.toHaveProperty(methodKey);

    expect(writeInvariantsJson.methods).toHaveProperty(methodKey);
    expect(writeInvariantsJson.methods[methodKey]).toMatchObject({
      abiSignature: "setPaused(bool)",
      requiredActor: {
        kind: "role",
        roles: ["FOUNDER_ROLE", "TIMELOCK_ROLE"],
      },
      postStateReadbacks: {
        checks: [expect.objectContaining({ method: "EmergencyFacet.getEmergencyState" })],
      },
      emittedEvents: { events: ["EmergencyFacet.EmergencyStateChanged"] },
      indexerExpectations: {
        mode: "required",
        events: ["EmergencyFacet.EmergencyStateChanged"],
        projections: ["emergency_incidents:ledger"],
      },
    });
  });
});
