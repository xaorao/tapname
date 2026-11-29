import { describe, expect, it } from "vitest";
import { isPublicIp } from "./netguard";

describe("webhook targets must be on the public internet", () => {
  it("allows ordinary public addresses", () => {
    for (const ip of ["1.1.1.1", "8.8.8.8", "93.184.216.34", "172.15.0.1", "172.32.0.1", "2606:4700:4700::1111", "2a00:1450:4001:81b::200e"]) expect(isPublicIp(ip), ip).toBe(true);
  });
  it("refuses this machine", () => {
    for (const ip of ["127.0.0.1", "127.255.255.254", "0.0.0.0", "::1", "::", "[::1]"]) expect(isPublicIp(ip), ip).toBe(false);
  });
  it("refuses private networks", () => {
    for (const ip of ["10.0.0.1", "10.255.255.255", "172.16.0.1", "172.31.255.255", "192.168.1.1", "100.64.0.1", "fc00::1", "fd12:3456::1"]) expect(isPublicIp(ip), ip).toBe(false);
  });
  it("refuses link-local and cloud metadata", () => {
    for (const ip of ["169.254.169.254", "169.254.0.1", "fe80::1"]) expect(isPublicIp(ip), ip).toBe(false);
  });
  it("refuses IPv4 addresses hidden inside IPv6", () => {
    for (const ip of ["::ffff:127.0.0.1", "::ffff:10.0.0.1", "::ffff:7f00:1", "64:ff9b::a00:1", "::127.0.0.1"]) expect(isPublicIp(ip), ip).toBe(false);
    expect(isPublicIp("::ffff:8.8.8.8")).toBe(true);
  });
  it("refuses multicast, reserved and documentation ranges", () => {
    for (const ip of ["224.0.0.1", "240.0.0.1", "255.255.255.255", "192.0.2.1", "198.51.100.1", "203.0.113.1", "198.18.0.1", "ff02::1", "2001:db8::1"]) expect(isPublicIp(ip), ip).toBe(false);
  });
  it("refuses anything that is not an address", () => {
    for (const ip of ["", "localhost", "example.com", "1.2.3", "256.1.1.1", "1.2.3.4.5", "0x7f.0.0.1", "2130706433"]) expect(isPublicIp(ip), ip).toBe(false);
  });
});
