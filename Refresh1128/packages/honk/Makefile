# Package upstream's reviewed, already stripped static aarch64-musl release.
include $(TOPDIR)/rules.mk

PKG_NAME:=honk
PKG_VERSION:=0.1.0_beta7
PKG_RELEASE:=2

PKG_SOURCE:=honk-core-v0.1.0-beta.7-aarch64-unknown-linux-musl-full.tar.gz
PKG_SOURCE_URL:=https://github.com/daeuniverse/honk/releases/download/v0.1.0-beta.7/
PKG_HASH:=27f7ec240766f0147f309dcd46393bb8a20c7661140523a202574d89309e398d
PKG_LICENSE:=GPL-3.0-only
PKG_LICENSE_FILES:=LICENSE

include $(INCLUDE_DIR)/package.mk

# Keep the official static executable byte-for-byte intact.
RSTRIP:=:

define Package/honk
  SECTION:=net
  CATEGORY:=Network
  SUBMENU:=Web Servers/Proxies
  TITLE:=Honk eBPF transparent proxy with embedded Doona
  URL:=https://github.com/daeuniverse/honk
  DEPENDS:=@TARGET_airoha_an7581 +kmod-veth +kmod-sched-core \
	+kmod-sched-bpf +kmod-nft-core +kmod-nft-queue +kmod-nfnetlink-queue \
	+kmod-nf-conntrack +firewall4 +bpftool-minimal +v2ray-geoip +v2ray-geosite
endef

define Package/honk/conffiles
/etc/config/honk
/etc/honk/config.dae
endef

define Build/Prepare
	$(INSTALL_DIR) $(PKG_BUILD_DIR)
	tar -xzf "$(DL_DIR)/$(PKG_SOURCE)" --strip-components=1 -C "$(PKG_BUILD_DIR)"
	echo '6f1bd42a34cd853408b786f542ac8c07c3900d17c72f1bbc160bbf1e0c9355d4  $(PKG_BUILD_DIR)/honk-core' | sha256sum -c -
endef

define Build/Compile
endef

define Package/honk/install
	$(INSTALL_DIR) $(1)/usr/bin $(1)/etc/init.d $(1)/etc/config $(1)/etc/honk
	$(INSTALL_BIN) $(PKG_BUILD_DIR)/honk-core $(1)/usr/bin/honk-core
	$(INSTALL_BIN) ./files/honk.init $(1)/etc/init.d/honk
	$(INSTALL_DIR) $(1)/usr/libexec
	$(INSTALL_BIN) ./files/honk-ppe-gate.sh $(1)/usr/libexec/honk-ppe-gate.sh
	$(INSTALL_CONF) ./files/honk.config $(1)/etc/config/honk
	$(INSTALL_CONF) ./files/config.dae $(1)/etc/honk/config.dae
	$(INSTALL_DIR) $(1)/usr/share/licenses/honk $(1)/usr/share/honk $(1)/lib/upgrade/keep.d
	$(INSTALL_DATA) $(PKG_BUILD_DIR)/LICENSE $(1)/usr/share/licenses/honk/LICENSE
	$(CP) $(PKG_BUILD_DIR)/doona $(PKG_BUILD_DIR)/doona-lite $(1)/usr/share/licenses/honk/
	$(LN) ../v2ray/geoip.dat $(1)/usr/share/honk/geoip.dat
	$(LN) ../v2ray/geosite.dat $(1)/usr/share/honk/geosite.dat
	printf '%s\n' '/etc/honk/data/' > $(1)/lib/upgrade/keep.d/honk
endef

$(eval $(call BuildPackage,honk))
