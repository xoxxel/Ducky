import assert from "node:assert/strict";
import { test } from "node:test";
import { isPublicAddress } from "./image-proxy.server.ts";

test("only public addresses may be fetched", () => {
  for (const address of ["8.8.8.8", "151.101.1.69", "2606:4700::1111", "::ffff:8.8.8.8"]) assert.ok(isPublicAddress(address), address);
  for (const address of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.9.9", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "localhost"]) {
    assert.equal(isPublicAddress(address), false, address);
  }
});
