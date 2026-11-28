'use strict';'require form';'require network';'require uci';'require ui';'require view';var STYLESHEET='view/onu/onu.css';var STYLESHEET_REV='20261125p';var VLAN_DEVICE='ct-wanup';var BRIDGE_DEVICE='br-wanup';function ensureStylesheet(){var href;if(document.querySelector('link[data-onu-stylesheet]'))
return;href=(typeof L.resource=='function')?L.resource(STYLESHEET):null;if(!href)
href=((L.env&&L.env.base_url)||'/luci-static/resources')+'/'+STYLESHEET;document.head.appendChild(E('link',{'rel':'stylesheet','href':href+'?v='+STYLESHEET_REV,'data-onu-stylesheet':''}));}
function markPageTitle(node,icon){if(node&&node.classList)
node.classList.add('onu-settings');var h2=node&&node.querySelector(':scope > h2[name="content"]');if(h2)
h2.setAttribute('data-onu-icon',icon);}
function markSectionIcon(node,icon){var card=node.querySelector('[id^="cbi-onu-internet"]');var section=card&&(card.classList.contains('cbi-section')?card:card.closest('.cbi-section'));var h3=section&&section.querySelector(':scope > h3');if(h3)
h3.setAttribute('data-onu-icon',icon);}
function listPonDevices(){return uci.sections('pon','xpon').map(function(line){return line.device||line['.name'];}).join(', ')||'-';}
function portsOf(value){return L.toArray(value).filter(function(port){return!!port;});}
function iptvPorts(){if(uci.get('onu-iptv','config','enabled')!=='1')
return[];switch(uci.get('onu-iptv','config','mode')){case'bridge':return portsOf(uci.get('onu-iptv','config','lan_port'));case'trunk':return portsOf(uci.get('onu-iptv','config','trunk_port'));}
return[];}
function voicePorts(){if(uci.get('onu-voice','network','enabled')!=='1')
return[];switch(uci.get('onu-voice','network','mode')){case'bridge':return portsOf(uci.get('onu-voice','network','lan_port'));case'trunk':return portsOf(uci.get('onu-voice','network','trunk_port'));}
return[];}
function foreignPorts(){return iptvPorts().concat(voicePorts());}
function portOwner(port){if(iptvPorts().indexOf(port)>=0)
return _('IPTV');if(voicePorts().indexOf(port)>=0)
return _('voice');return null;}
function selectedPorts(sectionId){return L.toArray(uci.get('onu-internet','config','ports'));}
function validatePorts(sectionId,value){var ports=L.toArray(value);var owner,i;if(!ports.length)
return _('Pick at least one LAN port for the internet bridge.');for(i=0;i<ports.length;i++){owner=portOwner(ports[i]);if(owner)
return _('This port is already bound by the %s page; free it there first.').format(owner);}
return true;}
function wantsIPv6(){switch(uci.get('onu-internet','config','ip_version')){case'ipv6':case'ipv4_ipv6':case'dual':return true;}
return false;}
function requestArgs(){var args={};var search=(window.location.search||'').replace(/^\?/,'');if(!search)
return args;search.split('&').forEach(function(pair){var index,key,value;if(!pair)
return;index=pair.indexOf('=');key=(index<0)?pair:pair.slice(0,index);value=(index<0)?'':pair.slice(index+1);try{args[decodeURIComponent(key)]=decodeURIComponent(value);}
catch(e){args[key]=value;}});return args;}
function fireChange(element){if(element)
element.dispatchEvent(new Event('change',{bubbles:true}));}
function syncBridgeHandoff(select,tmode){var shared=select.querySelector('option[value="shared"]');var placeholder=select.querySelector('option[value=""]');var current=select.value;var tagged=tmode==='tag';shared.hidden=shared.disabled=!tagged;if(!tagged&&current==='shared'){if(!placeholder){placeholder=E('option',{value:'',disabled:''},_('Choose a LAN bridge mode'));select.insertBefore(placeholder,select.firstChild);}
select.value='';}
else if(tagged&&placeholder){if(current==='')
select.value='shared';placeholder.remove();}
return select.value!==current;}
function whenElement(id,callback,tries){var element=document.getElementById(id);if(element)
return callback(element);if((tries||0)<=0)
return;window.setTimeout(function(){whenElement(id,callback,tries-1);},50);}
function applyDetectedVlan(){var args=requestArgs();var untag=(args.untag==='1');var vlan=(args.vlan||'').replace(/[^0-9]/g,'');var id=parseInt(vlan,10);if(!untag&&!(id>=1&&id<=4094))
return;whenElement('cbid.onu-internet.config.enabled',function(frame){var enabled=frame.querySelector('input[type="checkbox"]');if(!enabled)
return;if(!enabled.checked){enabled.checked=true;fireChange(enabled);}
whenElement('widget.cbid.onu-internet.config.transparent_mode',function(modeField){modeField.value=untag?'untag':'tag';fireChange(modeField);if(args.mode==='pppoe'||args.mode==='dhcp'){whenElement('widget.cbid.onu-internet.config.mode',function(modeSelect){modeSelect.value=args.mode;fireChange(modeSelect);},20);}
if(untag){ui.addNotification(null,E('p',{},_('The line answered without a VLAN tag, so transparent mode is set to UNTAG. Check the remaining fields and save.')),'info');return;}
whenElement('widget.cbid.onu-internet.config.vlan',function(field){field.value=vlan;fireChange(field);field.focus();if(field.select)
field.select();ui.addNotification(null,E('p',{},_('VLAN %s was filled in from the VLAN detection result. Check the remaining fields and save.').format(vlan)),'info');},40);},20);},20);}
return view.extend({load:function(){return Promise.all([network.getDevices(),uci.load('onu-internet'),uci.load('onu-iptv'),uci.load('onu-voice')]).then(function(results){return results[0];});},render:function(devices){var m,s,o,transparentMode,handoff,allLanPorts,lanPorts,current,taken;ensureStylesheet();m=new form.Map('onu-internet',_('Internet settings'),_('Configure Internet access and LAN port assignment.'));m.readonly=!L.hasViewPermission();s=m.section(form.NamedSection,'config','internet',_('Internet service'));s.addremove=false;o=s.option(form.Flag,'enabled',_('Enable'));o.default='0';o.rmempty=false;o.description=_('Disabling restores the original WAN configuration.');o=transparentMode=s.option(form.ListValue,'transparent_mode',_('VLAN mode'),_('TAG sets the ISP VLAN on the ONU. UNTAG leaves uplink traffic unchanged.'));o.default='tag';o.rmempty=false;o.value('tag',_('TAG (set VLAN)'));o.value('untag',_('UNTAG (transparent)'));o.depends('enabled','1');o=s.option(form.Value,'vlan',_('Internet VLAN'),_('Enter the Internet VLAN supplied by your ISP.'));o.placeholder='1-4094';o.datatype='range(1,4094)';o.rmempty=false;o.depends({enabled:'1',transparent_mode:'tag'});o.cfgvalue=function(section_id){if(uci.get('onu-internet','config','transparent_mode')==='untag')
return'';return uci.get('onu-internet','config','vlan')||'';};(function(){var origVlanParse=o.parse;o.parse=function(section_id){if(this.section.formvalue(section_id,'transparent_mode')==='untag')
return this.remove(section_id);return origVlanParse.call(this,section_id);};})();o=s.option(form.DummyValue,'_untag_vlan_note',_('Internet VLAN'));o.cfgvalue=function(){return _('Not used');};o.depends({enabled:'1',transparent_mode:'untag'});o=s.option(form.ListValue,'mode',_('Connection type'),_('Bridge: downstream router connects. DHCP or PPPoE: ONU connects.'));o.default='bridge';o.rmempty=false;o.value('bridge',_('Bridged'));o.value('dhcp',_('DHCP'));o.value('pppoe',_('PPPoE'));o.depends('enabled','1');o=handoff=s.option(form.ListValue,'handoff',_('LAN delivery'),_('Dedicated ports cannot manage the ONU. PPPoE + management requires TAG mode.'));o.default='dedicated';o.rmempty=false;o.value('dedicated',_('Dedicated bridge'));o.value('trunk',_('Tagged WAN + management'));o.value('shared',_('PPPoE + management'));o.depends({enabled:'1',mode:'bridge'});var renderHandoff=o.renderWidget;o.renderWidget=function(sectionId,optionIndex,cfgvalue){var widget=renderHandoff.call(this,sectionId,optionIndex,cfgvalue);syncBridgeHandoff(widget.querySelector('select'),transparentMode.cfgvalue(sectionId)||transparentMode.default);return widget;};var parseHandoff=o.parse;o.parse=function(sectionId){if(this.isActive(sectionId)){var value=this.formvalue(sectionId);if(!value||(value==='shared'&&transparentMode.formvalue(sectionId)!=='tag'))
return Promise.reject(new Error(_('Choose a LAN bridge mode supported by the current PON uplink setting.')));}
return parseHandoff.call(this,sectionId);};transparentMode.onchange=function(ev,sectionId,value){var select=this.map.findElement('id','widget.'+handoff.cbid(sectionId));if(select&&syncBridgeHandoff(select,value))
fireChange(select);};o=s.option(form.Value,'trunk_vlan',_('Downstream WAN VLAN'),_('Use the same WAN VLAN on the downstream router.'));o.placeholder='1-4094';o.datatype='range(1,4094)';o.rmempty=false;o.depends({enabled:'1',mode:'bridge',transparent_mode:'untag',handoff:'trunk'});allLanPorts=(devices||[]).map(function(device){return device.getName();}).filter(function(name){return/^lan[0-9]+$/.test(name);}).sort();taken=foreignPorts();lanPorts=allLanPorts.filter(function(name){return taken.indexOf(name)<0;});current=selectedPorts();if(lanPorts.length||current.length){o=s.option(form.MultiValue,'ports',_('LAN ports'),_('Select the ports connected to the downstream router.'));lanPorts.forEach(function(name){o.value(name);});current.forEach(function(name){if(lanPorts.indexOf(name)<0)
o.value(name);});o.rmempty=false;o.display_size=allLanPorts.length||3;o.validate=validatePorts;o.depends({enabled:'1',mode:'bridge'});}
else{var reason=allLanPorts.length?_('Every LAN port is already bound by the IPTV or voice page. Free one there first.'):_('No LAN port devices are available to bridge.');o=s.option(form.DummyValue,'_ports',_('LAN ports'));o.cfgvalue=function(){return reason;};o.depends({enabled:'1',mode:'bridge'});}
o=s.option(form.Flag,'ipoe',_('Allow IPoE traffic'),_('Enable for DHCP/IPoE service. Leave off for PPPoE-only access.'));o.default='0';o.rmempty=false;o.depends({enabled:'1',mode:'bridge',handoff:'dedicated'});o.depends({enabled:'1',mode:'bridge',handoff:'trunk'});var parseIpoe=o.parse;o.parse=function(sectionId){if(handoff.isActive(sectionId)&&handoff.formvalue(sectionId)==='shared'){return Promise.resolve(this.write(sectionId,'0'));}
return parseIpoe.call(this,sectionId);};o=s.option(form.ListValue,'ip_version',_('IP protocol version'));o.default='ipv4';o.rmempty=false;o.value('ipv4',_('IPv4 only'));o.value('ipv4_ipv6',_('IPv4/IPv6 dual stack'));if(uci.get('onu-internet','config','ip_version')==='ipv6')
o.value('ipv6',_('IPv6 only (no longer offered)'));o.depends({enabled:'1',mode:'pppoe'});o.depends({enabled:'1',mode:'dhcp'});o=s.option(form.Value,'username',_('PPPoE user name'));o.rmempty=false;o.depends({enabled:'1',mode:'pppoe'});o=s.option(form.Value,'password',_('PPPoE password'));o.password=true;o.rmempty=true;o.depends({enabled:'1',mode:'pppoe'});o=s.option(form.Value,'mtu',_('MTU'),_('Default: 1492 bytes.'));o.default='1492';o.datatype='range(576,1500)';o.rmempty=false;o.depends({enabled:'1',mode:'pppoe'});return m.render().then(function(map){if(!m.readonly)
applyDetectedVlan();markPageTitle(map,'globe');markSectionIcon(map,'route');return map;});}});