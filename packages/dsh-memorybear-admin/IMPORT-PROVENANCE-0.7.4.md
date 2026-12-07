# Import provenance: @redbearai/dsh-memorybear-admin 0.7.4

- Imported: 2026-12-07 (Asia/Shanghai), authorized by Ke (route A2, relayed by Jojo 14:30).
- Source profile: `/Users/ke/.dsh/profiles/mbadmin-dsbot/node_modules/@redbearai/dsh-memorybear-admin`
- Package version: 0.7.4 (from installed package.json)
- Scope: `skills/` and `presets/` only, copied verbatim (46 files). Icons in `assets/` were already tracked and are unchanged.
- Identical copies verified: mbadmin-test, mbadmin-web, mbadmin-dsbot (aggregate sha256 of per-file list: 0d9747a04c1bd32fb4725ec25a31162718a19e2c063f9bfcf70ea7a3984c94db).
- Caveat: these are installed package artifacts, not the original source tree; the TypeScript source (lib/index.ts, tests, scripts/build.ts) was not recovered. Divergence from the real upstream source is 待确认.
- Secret scan before commit: no keys/tokens found (only $MB_KEY env-var references).

## Per-file sha256

```
0f9669cd920c95bd038d3770d33715e757f20b59de200bb7b1ef2be833b7e5bc  presets/memorybear-admin.headless.patch.yml
fef2952c26eb5227c81fcd01b2340b8fc0d11300fc23ad08c321377ff3bda3ff  presets/memorybear-admin.patch.yml
82280a20bb3231d8163d0c309a8624b0c470e993fd2d735bb48b23b8fdd47d30  presets/roles/admin.headless.patch.yml
e34718e1b0207db060f08630ec2360d204a25573429ccfa7e5610a74a6ceee61  presets/roles/admin.profile.patch.yml
4c2c6705f6a515e2978d59c2da35fc8eaba7179b51d4f05997d6965c71015876  presets/roles/delivery.headless.patch.yml
c4df20f664efb45edc285b52d35bb132ac428adfe343b9429dfd1083060bf178  presets/roles/delivery.profile.patch.yml
f69828a12499fb7ebecedeaa1b5158d2a04d918734da2c14da8b8f53c2906b32  presets/roles/sales.headless.patch.yml
8da1b77f37d54445a79e65adf55e4eeebaac3c3b274498f8f41a9b605ddd7bb6  presets/roles/sales.profile.patch.yml
03acc60ae29a575d6da63b3270f0c383ff72abfd8c69fbd1b3168adb7ff6c4cf  presets/team/memorybear-team.headless.patch.yml
b77e67d37faf713717e648121e51a95a014202188ca8e5efa606de1226228791  presets/team/memorybear-team.profile.patch.yml
fd90ac57719cc06568bda24d86300a0dfe6a6e1b912159357ff6720223b2a19e  skills/admin/mb-demo-data/SKILL.md
6e0237d41265be3b70ae73ac0dfffd7fb5209e855e15378bc95884d60bec83ef  skills/admin/mb-demo-data/scenarios/companion.md
05c4b30ed65174af621cae212c75f540dc1d5a9df3c147aa611d207149a53f05  skills/admin/mb-demo-data/scenarios/ecommerce-aftersales.md
9bfdf3303f12f0939f3e1a6d81b0d6d2c8d3f121e48e38b5949964a5d1c31f50  skills/admin/mb-demo-data/scenarios/eldercare.md
1ee8508b78ac400e23368cb1f71bbb0c09c136498357f58fe351b8cebdb765b7  skills/admin/mb-demo-data/scenarios/finance-advisor.md
60d002d6a865376fe44bf1ca1af60fa566d600ea084616517704e759a69ca8cb  skills/admin/mb-demo-data/scenarios/hotel-concierge.md
88dcefb5a4cb3b834aad8d1d7e9e33d9180731b9035e5622be4abf85d8703223  skills/admin/mb-demo-data/scenarios/k12-tutoring.md
da03342068ae32b875c589361520cd88a103b7904387e55e9b1fdd907c167861  skills/admin/mb-demo-data/scenarios/medical-followup.md
e703bfad5a2d1c06d8e8b519ec7e72084de05fad5e6eda529aab27554d1f14ee  skills/admin/mb-kb-bulk-import/SKILL.md
58b3d9cd8697ee92cc78e48ffd23b1ead8293ae7a78a0cdf64d2e7361c1aa587  skills/admin/mb-kb-launch/SKILL.md
1c774aeb3745da646fe40c5cc9db459306e3ce9c066a12c906865757472c2614  skills/admin/mb-kb-repair/SKILL.md
ef00a3c434f6ca6e0c08956a40c1bdfba62c53e4b461add7ee0947a8d666855f  skills/admin/mb-memory-config-tuning/SKILL.md
d3525cd0acbb0f1b76a45fec11662873fd5a46a9e654efe3c78b8cb423a0b9c8  skills/admin/mb-memory-integration-test/SKILL.md
dc788f6e9451b42c4535db4ea5908118f7b3e0d55b35a00ea45be49b20d7c4c7  skills/admin/mb-memory-migration/SKILL.md
70fcc8ba10e17c35176491d054665237c1da85b7453d1144eee4941ed6d51242  skills/admin/mb-poc-setup/SKILL.md
972ef976e7005f9ca22627e05e8c4e399fea8c8f631cde3870734d87f389aac2  skills/delivery/mb-industry-config/SKILL.md
65cb6f77480d700ad52247252635b83de7d1ed6b1118bf797973622631c8c727  skills/sales/mb-cross-user-insight/SKILL.md
62832d091883c816ee2da39270f82afbf12ff6576527b1045bcff1532ef4dc19  skills/sales/mb-delivery-checklist/SKILL.md
eb511f0773c2a9385b479a9d0f319b27c467cd615a0c028c6c2102716ec4ab50  skills/sales/mb-delivery-report/SKILL.md
a4c8d57762d81c1a89988e1596a15ea6e490afa9fc76b84c89b63e38d2cc5a9b  skills/sales/mb-demo-reset/SKILL.md
03a329c0dcceb08b23b81351c6c05415d12ce31f786b70799e79c1939224aa5a  skills/sales/mb-demo-script/SKILL.md
6d5bf9fe2bdcd1059b9c01c4ed646016cb76160a058dc154a7ac31376a586ac6  skills/sales/mb-emotion-report/SKILL.md
c036cd513d1449fb5b81d94d533d00e6cebcc87b4b0c8aada0ab2b61f809e236  skills/sales/mb-faq-eval/SKILL.md
fc5095340d5b02df532060be5077f9788afc0bd33a346dd27dd00eaa382f30ab  skills/sales/mb-handover-guide/SKILL.md
5b164c3822d149788acafb218e5f05c8cb3d358ac1d104cf17517049fd4804f9  skills/sales/mb-kb-graph/SKILL.md
807076fe33998ff8498affdbf74fab93c9c129222509ee25d2a2ada5d311bc58  skills/sales/mb-memory-forgetting-review/SKILL.md
fab3c6d7641a87b02b4ed8bacf70bc104fa78b1f51e3cf313f9e6081a310bf0c  skills/sales/mb-memory-graph-explore/SKILL.md
4952b09348681fdf1f8d880f1994ce4b05bb0915fe5c0c31e736c57e9cb980d5  skills/sales/mb-memory-quality/SKILL.md
dbb84421d940620acbe932966f291f7527bfd7b71ea314f64e1bf11ae11b2f4b  skills/sales/mb-memory-recall-eval/SKILL.md
79191e3483b7fa1b8f033c951bbe27d480517cdaabf1380fe07e51b364c51469  skills/sales/mb-memory-timeline/SKILL.md
bb6f9b9bb8e3bbee86bed9dd86fe5fcb598254e666755d4fcc7abd5ee0a70cf4  skills/sales/mb-ontology-setup/SKILL.md
29b44097753ac0fe108b77319f860aade3da75a745d8e15a5e766a8869498d66  skills/sales/mb-ops-weekly/SKILL.md
d16f21bc6308395f94904918e77e6531c982adb4fbe439c644668ddea31d0a3c  skills/sales/mb-retrieval-diagnosis/SKILL.md
3a4a7db054f6fddeda65db7c9c6350e087c18e7859f304a23dae29d1631ec274  skills/sales/mb-test-data-audit/SKILL.md
af11ed660b7830c4ed79be59dd17fed1d78db694958af7b775ea7a52e6bc1127  skills/sales/mb-user-profile/SKILL.md
a9e28331c09ea91ea106fab104c61930789cc4ad8d7076ecde5ba8ffb4107d49  skills/sales/mb-workspace-inspection/SKILL.md
```
