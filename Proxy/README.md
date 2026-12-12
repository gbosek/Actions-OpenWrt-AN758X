# R68-Proxy for XG2010G

Same Linux 6.18.60/PON R68, MWAN4, wired 998 and Naoki66 baseline as the
non-proxy build. The build label ends in its UTC+8 start date and minute.

A clean install ships both proxies disabled, with no personal configuration
or subscription. Test Ethernet, PON and MWAN4 first. Enable only one proxy,
and test DNS, IPv6, routing and failover again. Proxy-captured flows are not
PPE-forwarded NAT flows; no runtime coexistence or throughput claim is made.

* Honk uses eBPF and requires matching kernel BTF. Its shipped Doona listener
  is loopback-only. For Doona, use the secure admin path documented by its LuCI
  page. Imported settings can set a different listen address.
* OpenClash includes the generic ARM64 Mihomo core. Its first-boot script
  initializes only application state, not firewall includes or web servers.
  An enabled OpenClash start manages its own firewall/DNS configuration.
* The audited default and core hashes refer to what ships in the image.
  A settings-preserving upgrade can restore an older proxy configuration,
  enable flag or executable. Review those before enabling either service.
* This is a sysupgrade image for gemtek,xg2010g, not a stock flash package.
  Check UBI space and prepare a rollback before flashing.
