import type {
  CIItem,
  CIRelationship,
  CriticalityWeight,
} from "../../types/cmdb";

const ZENDEV_COMPANY = "ZenDev Software Technologies";
const ZENDEV_COMPANY_ID = "CMP_1001_ZENDEV";
const ZENDEV_DOMAIN = "zendev.zenops.io";

/**
 * Mapping from zenops-incident-management `src/data/cis.js` IDs to CMDB ZenDev IDs.
 * `ci-okta` maps to the existing `CI-1007` (`okta-enterprise-identity-tenant`).
 */
export const INCIDENT_TO_CMDB_CI_ID_MAP = {
  "ci-okta": "CI-1007",
  "ci-vpn-gw": "CI-2001",
  "ci-airtel-mpls": "CI-2002",
  "ci-chennai-rtr": "CI-2003",
  "ci-wifi-ctrl": "CI-2004",
  "ci-web-prd-03": "CI-2005",
  "ci-oracle-rac": "CI-2006",
  "ci-exchange-01": "CI-2007",
  "ci-sap-prd": "CI-2008",
  "ci-payroll-01": "CI-2009",
  "ci-banking-gw": "CI-2010",
  "ci-dell-fleet": "CI-2011",
} as const;

/**
 * 11 new ZenDev CIs seeded from zenops-incident-management `src/data/cis.js`
 * (all except `ci-okta`, which maps to existing `CI-1007`).
 */
export const INCIDENT_SEED_CIS: CIItem[] = [
  {
    id: "CI-2001",
    name: "Company-VPN-GW-01",
    sys_class_name: "cmdb_ci_network_switch",
    sys_class_path: "cmdb_ci > cmdb_ci_hardware > cmdb_ci_network_switch",
    company: ZENDEV_COMPANY,
    company_id: ZENDEV_COMPANY_ID,
    sys_domain: ZENDEV_DOMAIN,
    department: "Infrastructure",
    ciClass: "Network Device",
    description:
      "Primary Palo Alto GlobalProtect VPN gateway terminating remote access and branch IPsec tunnels.",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 1 - Mission Critical",
    owner: "ArjunVenkatesh K (Principal Network Engineer)",
    owned_by: "ArjunVenkatesh K (Principal Network Engineer)",
    supportGroup: "Network & Security Operations",
    support_group: "Network & Security Operations",
    assignment_group: "Network & Security Operations",
    vendor: "Palo Alto Networks",
    manufacturer: "Palo Alto Networks",
    model: "GlobalProtect VPN Gateway (PAN-OS 11.1.4)",
    locationId: "loc-in-maa-dc1",
    location: "Chennai DC1 (Siruseri)",
    installDate: "2023-06-15",
    dataClassification: "Restricted",
    complianceFlags: ["ISO27001", "SOC2"],
    identificationKeys: {
      fqdn: "vpn-gw-01.zendev.in",
      uuid: "inc-seed-ci-vpn-gw-2001",
    },
    discoverySource: "Nmap Network Scanner",
    firstDiscovered: "2023-06-16T08:00:00Z",
    lastDiscovered: "2026-12-14T08:15:00Z",
    lastVerified: "2026-12-14T08:15:00Z",
    sourceRanking: 4,
    trustScore: 94,
    scoreComponents: {
      completeness: 94,
      freshness: 96,
      accuracy: 93,
      reconciliation: 93,
    },
    scoreReasons: [
      "Seeded from Incident Management CMDB fixtures (ci-vpn-gw)",
      "Active GlobalProtect telemetry and recent change tracking",
    ],
    qualityFlags: ["VPN Concentrator", "HA Active"],
    attributes: {
      deviceType: "Gateway",
      firmwareVersion: "PAN-OS 11.1.4",
      highAvailability: true,
      incidentCiId: "ci-vpn-gw",
      incidentServiceId: "svc-vpn",
    },
    createdAt: "2023-06-15T00:00:00Z",
    updatedAt: "2026-12-14T08:15:00Z",
  },
  {
    id: "CI-2002",
    name: "Airtel-MPLS-Core-IN",
    sys_class_name: "cmdb_ci_network_switch",
    sys_class_path: "cmdb_ci > cmdb_ci_hardware > cmdb_ci_network_switch",
    company: ZENDEV_COMPANY,
    company_id: ZENDEV_COMPANY_ID,
    sys_domain: ZENDEV_DOMAIN,
    department: "Infrastructure",
    ciClass: "Network Device",
    description:
      "Managed Airtel Enterprise MPLS core backbone linking all Indian branch offices and data centers.",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 1 - Mission Critical",
    owner: "Airtel Enterprise NOC (External Carrier Engineer)",
    owned_by: "Airtel Enterprise NOC (External Carrier Engineer)",
    supportGroup: "Network & Security Operations",
    support_group: "Network & Security Operations",
    assignment_group: "Network & Security Operations",
    vendor: "Airtel Enterprise",
    manufacturer: "Cisco / Carrier MPLS",
    model: "Managed MPLS WAN Core",
    locationId: null,
    location: "Multi-Branch",
    installDate: "2022-03-01",
    dataClassification: "Internal",
    complianceFlags: ["ISO27001"],
    identificationKeys: {
      fqdn: "mpls-core-in.airtel.zendev.internal",
      uuid: "inc-seed-ci-airtel-mpls-2002",
    },
    discoverySource: "ServiceNow Bridge",
    firstDiscovered: "2022-03-05T08:00:00Z",
    lastDiscovered: "2026-12-10T09:00:00Z",
    lastVerified: "2026-12-01T10:00:00Z",
    sourceRanking: 3,
    trustScore: 81,
    scoreComponents: {
      completeness: 78,
      freshness: 84,
      accuracy: 82,
      reconciliation: 80,
    },
    scoreReasons: [
      "Seeded from Incident Management CMDB fixtures (ci-airtel-mpls)",
      "External carrier-managed multi-branch circuit (no single physical site)",
    ],
    qualityFlags: ["Carrier Managed", "Vendor: Airtel"],
    attributes: {
      deviceType: "Router",
      vendor: "Airtel Enterprise",
      incidentCiId: "ci-airtel-mpls",
      incidentServiceId: "svc-vpn",
      incidentSupportGroup: "Vendor – Airtel",
    },
    createdAt: "2022-03-01T00:00:00Z",
    updatedAt: "2026-12-10T09:00:00Z",
  },
  {
    id: "CI-2003",
    name: "Chennai-Branch-Router",
    sys_class_name: "cmdb_ci_network_switch",
    sys_class_path: "cmdb_ci > cmdb_ci_hardware > cmdb_ci_network_switch",
    company: ZENDEV_COMPANY,
    company_id: ZENDEV_COMPANY_ID,
    sys_domain: ZENDEV_DOMAIN,
    department: "Infrastructure",
    ciClass: "Network Device",
    description:
      "WAN edge router serving Chennai HQ office connectivity and BGP failover routing.",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 2 - Business Critical",
    owner: "Meera Nair (Network Engineer)",
    owned_by: "Meera Nair (Network Engineer)",
    supportGroup: "Network & Security Operations",
    support_group: "Network & Security Operations",
    assignment_group: "Network & Security Operations",
    vendor: "Cisco Systems",
    manufacturer: "Cisco",
    model: "ISR 4431",
    locationId: "loc-in-maa-office",
    location: "Chennai Office",
    installDate: "2022-09-10",
    dataClassification: "Internal",
    complianceFlags: ["ISO27001"],
    identificationKeys: {
      fqdn: "rtr-maa-hq-01.zendev.internal",
      uuid: "inc-seed-ci-chennai-rtr-2003",
    },
    discoverySource: "Nmap Network Scanner",
    firstDiscovered: "2022-09-11T08:00:00Z",
    lastDiscovered: "2026-12-11T22:00:00Z",
    lastVerified: "2026-12-11T22:00:00Z",
    sourceRanking: 4,
    trustScore: 89,
    scoreComponents: {
      completeness: 88,
      freshness: 92,
      accuracy: 89,
      reconciliation: 87,
    },
    scoreReasons: [
      "Seeded from Incident Management CMDB fixtures (ci-chennai-rtr)",
      "BGP route-map configuration recently verified",
    ],
    qualityFlags: ["BGP Enabled"],
    attributes: {
      deviceType: "Router",
      incidentCiId: "ci-chennai-rtr",
      incidentServiceId: "svc-wifi",
    },
    createdAt: "2022-09-10T00:00:00Z",
    updatedAt: "2026-12-11T22:00:00Z",
  },
  {
    id: "CI-2004",
    name: "Aruba-WLC-BLR-01",
    sys_class_name: "cmdb_ci_network_switch",
    sys_class_path: "cmdb_ci > cmdb_ci_hardware > cmdb_ci_network_switch",
    company: ZENDEV_COMPANY,
    company_id: ZENDEV_COMPANY_ID,
    sys_domain: ZENDEV_DOMAIN,
    department: "Infrastructure",
    ciClass: "Network Device",
    description:
      "Aruba wireless LAN controller managing 802.1X corporate Wi-Fi access points across Bengaluru.",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 2 - Business Critical",
    owner: "Meera Nair (Network Engineer)",
    owned_by: "Meera Nair (Network Engineer)",
    supportGroup: "Network & Security Operations",
    support_group: "Network & Security Operations",
    assignment_group: "Network & Security Operations",
    vendor: "HPE Aruba Networking",
    manufacturer: "Aruba",
    model: "Mobility Controller 7220",
    locationId: "loc-in-blr-office",
    location: "Bangalore Office",
    installDate: "2023-02-20",
    dataClassification: "Internal",
    complianceFlags: ["ISO27001"],
    identificationKeys: {
      fqdn: "aruba-wlc-blr-01.zendev.internal",
      uuid: "inc-seed-ci-wifi-ctrl-2004",
    },
    discoverySource: "Nmap Network Scanner",
    firstDiscovered: "2023-02-21T08:00:00Z",
    lastDiscovered: "2026-12-12T10:00:00Z",
    lastVerified: "2026-12-12T10:00:00Z",
    sourceRanking: 4,
    trustScore: 96,
    scoreComponents: {
      completeness: 96,
      freshness: 97,
      accuracy: 96,
      reconciliation: 95,
    },
    scoreReasons: [
      "Seeded from Incident Management CMDB fixtures (ci-wifi-ctrl)",
      "Active 802.1X wireless controller telemetry",
    ],
    qualityFlags: ["802.1X Enforced"],
    attributes: {
      deviceType: "Switch",
      incidentCiId: "ci-wifi-ctrl",
      incidentServiceId: "svc-wifi",
    },
    createdAt: "2023-02-20T00:00:00Z",
    updatedAt: "2026-12-12T10:00:00Z",
  },
  {
    id: "CI-2005",
    name: "Web-Server-PRD-03",
    sys_class_name: "cmdb_ci_server",
    sys_class_path: "cmdb_ci > cmdb_ci_hardware > cmdb_ci_server",
    company: ZENDEV_COMPANY,
    company_id: ZENDEV_COMPANY_ID,
    sys_domain: ZENDEV_DOMAIN,
    department: "Infrastructure",
    ciClass: "Server/VM",
    description:
      "Production Windows/IIS web application host serving Core Banking workloads in Bengaluru DC1.",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 1 - Mission Critical",
    owner: "Siddharth Kulkarni (Windows Systems Lead)",
    owned_by: "Siddharth Kulkarni (Windows Systems Lead)",
    supportGroup: "Enterprise Workplace Systems",
    support_group: "Enterprise Workplace Systems",
    assignment_group: "Enterprise Workplace Systems",
    vendor: "Microsoft",
    manufacturer: "VMware ESXi",
    model: "Windows Server 2022 VM",
    locationId: "loc-in-blr-dc1",
    location: "Bangalore DC1",
    os: "Windows Server 2022",
    installDate: "2023-01-18",
    dataClassification: "Confidential",
    complianceFlags: ["PCI-DSS", "SOC2"],
    identificationKeys: {
      fqdn: "web-server-prd-03.zendev.internal",
      uuid: "inc-seed-ci-web-prd-03-2005",
    },
    discoverySource: "Datadog APM Agent",
    firstDiscovered: "2023-01-19T08:00:00Z",
    lastDiscovered: "2026-12-14T03:30:00Z",
    lastVerified: "2026-12-14T03:30:00Z",
    sourceRanking: 4,
    trustScore: 76,
    scoreComponents: {
      completeness: 78,
      freshness: 80,
      accuracy: 74,
      reconciliation: 72,
    },
    scoreReasons: [
      "Seeded from Incident Management CMDB fixtures (ci-web-prd-03)",
      "Recent IIS/.NET patch requires follow-up verification",
    ],
    qualityFlags: ["Patch Pending Review"],
    attributes: {
      hostname: "Web-Server-PRD-03",
      osName: "Windows Server 2022",
      virtualizationType: "VMware vSphere",
      isVirtual: true,
      incidentCiId: "ci-web-prd-03",
      incidentServiceId: "svc-banking",
    },
    createdAt: "2023-01-18T00:00:00Z",
    updatedAt: "2026-12-14T03:30:00Z",
  },
  {
    id: "CI-2006",
    name: "Oracle-DB-Cluster-01",
    sys_class_name: "cmdb_ci_database",
    sys_class_path: "cmdb_ci > cmdb_ci_appl > cmdb_ci_database",
    company: ZENDEV_COMPANY,
    company_id: ZENDEV_COMPANY_ID,
    sys_domain: ZENDEV_DOMAIN,
    department: "Platform Engineering",
    ciClass: "Database",
    description:
      "Production Oracle 19c RAC database cluster supporting SAP ERP, Payroll, and Core Banking web services.",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 1 - Mission Critical",
    owner: "Raghavendra Rao (Lead Database Administrator)",
    owned_by: "Raghavendra Rao (Lead Database Administrator)",
    supportGroup: "Database Administration (DBA)",
    support_group: "Database Administration (DBA)",
    assignment_group: "Database Administration (DBA)",
    vendor: "Oracle Corporation",
    manufacturer: "Oracle",
    model: "Oracle RAC 19c (RU 19.24)",
    locationId: "loc-in-hyd-dc1",
    location: "Hyderabad DC1",
    installDate: "2022-05-12",
    dataClassification: "Restricted",
    complianceFlags: ["SOX", "ISO27001", "SOC2"],
    identificationKeys: {
      fqdn: "oracle-rac-01.hyd.zendev.internal",
      uuid: "inc-seed-ci-oracle-rac-2006",
    },
    discoverySource: "VMware vSphere Connector",
    firstDiscovered: "2022-05-13T08:00:00Z",
    lastDiscovered: "2026-12-13T23:45:00Z",
    lastVerified: "2026-12-13T23:45:00Z",
    sourceRanking: 5,
    trustScore: 98,
    scoreComponents: {
      completeness: 98,
      freshness: 99,
      accuracy: 98,
      reconciliation: 97,
    },
    scoreReasons: [
      "Seeded from Incident Management CMDB fixtures (ci-oracle-rac)",
      "Verified RAC cluster health and backup policy",
    ],
    qualityFlags: ["RAC Multi-Node", "SOX Scope"],
    attributes: {
      dbEngine: "Oracle Database",
      dbVersion: "19c RU 19.24",
      replicationRole: "Primary RAC Cluster",
      encryptionEnabled: true,
      incidentCiId: "ci-oracle-rac",
      incidentServiceId: "svc-sap",
    },
    createdAt: "2022-05-12T00:00:00Z",
    updatedAt: "2026-12-13T23:45:00Z",
  },
  {
    id: "CI-2007",
    name: "Exchange-MBX-Cluster",
    sys_class_name: "cmdb_ci_appl",
    sys_class_path: "cmdb_ci > cmdb_ci_appl",
    company: ZENDEV_COMPANY,
    company_id: ZENDEV_COMPANY_ID,
    sys_domain: ZENDEV_DOMAIN,
    department: "Infrastructure",
    ciClass: "Application",
    description:
      "Hybrid Microsoft Exchange mailbox cluster providing enterprise email and calendar services.",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 1 - Mission Critical",
    owner: "Neha Sharma (Systems Administrator)",
    owned_by: "Neha Sharma (Systems Administrator)",
    supportGroup: "Enterprise Workplace Systems",
    support_group: "Enterprise Workplace Systems",
    assignment_group: "Enterprise Workplace Systems",
    vendor: "Microsoft",
    manufacturer: "Microsoft",
    model: "Exchange Online Hybrid",
    locationId: "loc-in-maa-dc1",
    location: "Chennai DC1 (Siruseri)",
    installDate: "2022-07-01",
    dataClassification: "Confidential",
    complianceFlags: ["ISO27001", "SOC2"],
    identificationKeys: {
      fqdn: "exchange-mbx.zendev.internal",
      uuid: "inc-seed-ci-exchange-01-2007",
    },
    discoverySource: "Azure Resource Graph",
    firstDiscovered: "2022-07-02T08:00:00Z",
    lastDiscovered: "2026-12-10T19:00:00Z",
    lastVerified: "2026-12-10T19:00:00Z",
    sourceRanking: 4,
    trustScore: 92,
    scoreComponents: {
      completeness: 92,
      freshness: 93,
      accuracy: 92,
      reconciliation: 91,
    },
    scoreReasons: [
      "Seeded from Incident Management CMDB fixtures (ci-exchange-01)",
      "Active hybrid mailbox sync and add-in deployment verified",
    ],
    qualityFlags: ["Hybrid M365"],
    attributes: {
      appName: "Microsoft Exchange",
      deploymentType: "Hybrid",
      incidentCiId: "ci-exchange-01",
      incidentServiceId: "svc-mail",
    },
    createdAt: "2022-07-01T00:00:00Z",
    updatedAt: "2026-12-10T19:00:00Z",
  },
  {
    id: "CI-2008",
    name: "SAP-ERP-PRD-01",
    sys_class_name: "cmdb_ci_appl",
    sys_class_path: "cmdb_ci > cmdb_ci_appl",
    company: ZENDEV_COMPANY,
    company_id: ZENDEV_COMPANY_ID,
    sys_domain: ZENDEV_DOMAIN,
    department: "Business Systems",
    ciClass: "Application",
    description:
      "Production SAP S/4HANA ERP application instance handling Finance and Procurement workflows.",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 1 - Mission Critical",
    owner: "Harishankar Verma (Enterprise App Support Lead)",
    owned_by: "Harishankar Verma (Enterprise App Support Lead)",
    supportGroup: "Core Infrastructure & Cloud Ops",
    support_group: "Core Infrastructure & Cloud Ops",
    assignment_group: "Core Infrastructure & Cloud Ops",
    vendor: "SAP SE",
    manufacturer: "SAP",
    model: "SAP S/4HANA Enterprise",
    locationId: "loc-in-hyd-dc1",
    location: "Hyderabad DC1",
    installDate: "2022-04-01",
    dataClassification: "Restricted",
    complianceFlags: ["SOX", "ISO27001"],
    identificationKeys: {
      fqdn: "sap-erp-prd-01.hyd.zendev.internal",
      uuid: "inc-seed-ci-sap-prd-2008",
    },
    discoverySource: "ServiceNow Bridge",
    firstDiscovered: "2022-04-02T08:00:00Z",
    lastDiscovered: "2026-12-13T23:45:00Z",
    lastVerified: "2026-12-13T23:45:00Z",
    sourceRanking: 5,
    trustScore: 91,
    scoreComponents: {
      completeness: 91,
      freshness: 92,
      accuracy: 91,
      reconciliation: 90,
    },
    scoreReasons: [
      "Seeded from Incident Management CMDB fixtures (ci-sap-prd)",
      "Core ERP platform mapped to grp-app (Core Infrastructure & Cloud Ops)",
    ],
    qualityFlags: ["SOX Scope", "ERP Core"],
    attributes: {
      appName: "SAP S/4HANA",
      architectureType: "Enterprise ERP",
      incidentCiId: "ci-sap-prd",
      incidentServiceId: "svc-sap",
      incidentSupportGroup: "App Support",
    },
    createdAt: "2022-04-01T00:00:00Z",
    updatedAt: "2026-12-13T23:45:00Z",
  },
  {
    id: "CI-2009",
    name: "Payroll-Engine-PRD",
    sys_class_name: "cmdb_ci_appl",
    sys_class_path: "cmdb_ci > cmdb_ci_appl",
    company: ZENDEV_COMPANY,
    company_id: ZENDEV_COMPANY_ID,
    sys_domain: ZENDEV_DOMAIN,
    department: "Business Systems",
    ciClass: "Application",
    description:
      "Production payroll processing engine handling TDS calculations, payslips, and Form-16 generation.",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 2 - Business Critical",
    owner: "KavyaSundaram R (SAP & Payroll Specialist)",
    owned_by: "KavyaSundaram R (SAP & Payroll Specialist)",
    supportGroup: "Core Infrastructure & Cloud Ops",
    support_group: "Core Infrastructure & Cloud Ops",
    assignment_group: "Core Infrastructure & Cloud Ops",
    vendor: "Internal Engineering",
    manufacturer: "ZenDev Systems",
    model: "Payroll Engine PRD",
    locationId: "loc-in-hyd-dc1",
    location: "Hyderabad DC1",
    installDate: "2022-10-15",
    dataClassification: "PII / PCI",
    complianceFlags: ["SOX", "ISO27001"],
    identificationKeys: {
      fqdn: "payroll-engine-prd.hyd.zendev.internal",
      uuid: "inc-seed-ci-payroll-01-2009",
    },
    discoverySource: "ServiceNow Bridge",
    firstDiscovered: "2022-10-16T08:00:00Z",
    lastDiscovered: "2026-12-10T12:00:00Z",
    lastVerified: "2026-12-10T12:00:00Z",
    sourceRanking: 4,
    trustScore: 95,
    scoreComponents: {
      completeness: 95,
      freshness: 95,
      accuracy: 96,
      reconciliation: 94,
    },
    scoreReasons: [
      "Seeded from Incident Management CMDB fixtures (ci-payroll-01)",
      "Core payroll application mapped to grp-app (Core Infrastructure & Cloud Ops)",
    ],
    qualityFlags: ["PII Attested"],
    attributes: {
      appName: "Payroll Engine",
      incidentCiId: "ci-payroll-01",
      incidentServiceId: "svc-payroll",
      incidentSupportGroup: "App Support",
    },
    createdAt: "2022-10-15T00:00:00Z",
    updatedAt: "2026-12-10T12:00:00Z",
  },
  {
    id: "CI-2010",
    name: "Core-Banking-API-GW",
    sys_class_name: "cmdb_ci_appl",
    sys_class_path: "cmdb_ci > cmdb_ci_appl",
    company: ZENDEV_COMPANY,
    company_id: ZENDEV_COMPANY_ID,
    sys_domain: ZENDEV_DOMAIN,
    department: "Business Systems",
    ciClass: "Application",
    description:
      "Production Core Banking API gateway routing IMPS/NEFT settlement traffic at up to 8,500 RPS.",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 1 - Mission Critical",
    owner: "Gautam Bose (Core Banking SRE)",
    owned_by: "Gautam Bose (Core Banking SRE)",
    supportGroup: "Core Infrastructure & Cloud Ops",
    support_group: "Core Infrastructure & Cloud Ops",
    assignment_group: "Core Infrastructure & Cloud Ops",
    vendor: "Internal Engineering",
    manufacturer: "ZenDev Systems",
    model: "Core Banking API Gateway",
    locationId: "loc-in-blr-dc1",
    location: "Bangalore DC1",
    installDate: "2023-03-01",
    dataClassification: "PII / PCI",
    complianceFlags: ["PCI-DSS", "SOC2", "ISO27001"],
    identificationKeys: {
      fqdn: "core-banking-gw.blr.zendev.internal",
      uuid: "inc-seed-ci-banking-gw-2010",
    },
    discoverySource: "Datadog APM Agent",
    firstDiscovered: "2023-03-02T08:00:00Z",
    lastDiscovered: "2026-12-14T01:10:00Z",
    lastVerified: "2026-12-14T01:10:00Z",
    sourceRanking: 5,
    trustScore: 88,
    scoreComponents: {
      completeness: 89,
      freshness: 92,
      accuracy: 86,
      reconciliation: 85,
    },
    scoreReasons: [
      "Seeded from Incident Management CMDB fixtures (ci-banking-gw)",
      "Core banking gateway mapped to grp-app (Core Infrastructure & Cloud Ops)",
    ],
    qualityFlags: ["PCI Scope Attested"],
    attributes: {
      appName: "Core Banking API Gateway",
      architectureType: "API Gateway",
      incidentCiId: "ci-banking-gw",
      incidentServiceId: "svc-banking",
      incidentSupportGroup: "App Support",
    },
    createdAt: "2023-03-01T00:00:00Z",
    updatedAt: "2026-12-14T01:10:00Z",
  },
  {
    id: "CI-2011",
    name: "Dell-Latitude-7440-Fleet",
    sys_class_name: "cmdb_ci_endpoint",
    sys_class_path: "cmdb_ci > cmdb_ci_hardware > cmdb_ci_endpoint",
    company: ZENDEV_COMPANY,
    company_id: ZENDEV_COMPANY_ID,
    sys_domain: ZENDEV_DOMAIN,
    department: "IT Operations",
    ciClass: "Endpoint",
    description:
      "Managed corporate laptop fleet (Dell Latitude 7440 workstations) deployed across all ZenDev branches.",
    lifecycleStatus: "In Use",
    operationalStatus: "Operational",
    environment: "Production",
    businessCriticality: "Tier 3 - Business Operational",
    owner: "Divya Krishnan (Senior Service Desk Analyst)",
    owned_by: "Divya Krishnan (Senior Service Desk Analyst)",
    supportGroup: "Enterprise Workplace Systems",
    support_group: "Enterprise Workplace Systems",
    assignment_group: "Enterprise Workplace Systems",
    vendor: "Dell Technologies",
    manufacturer: "Dell",
    model: "Latitude 7440",
    locationId: null,
    location: "All Branches",
    installDate: "2024-01-15",
    dataClassification: "Internal",
    complianceFlags: ["ISO27001"],
    identificationKeys: {
      uuid: "inc-seed-ci-dell-fleet-2011",
    },
    discoverySource: "CrowdStrike Falcon Sensor",
    firstDiscovered: "2024-01-16T08:00:00Z",
    lastDiscovered: "2026-12-12T11:00:00Z",
    lastVerified: "2026-12-12T11:00:00Z",
    sourceRanking: 4,
    trustScore: 87,
    scoreComponents: {
      completeness: 84,
      freshness: 90,
      accuracy: 88,
      reconciliation: 86,
    },
    scoreReasons: [
      "Seeded from Incident Management CMDB fixtures (ci-dell-fleet)",
      "Distributed corporate endpoint fleet (no single physical site)",
    ],
    qualityFlags: ["BitLocker Enforced"],
    attributes: {
      os: "Windows 11 Enterprise 24H2",
      incidentCiId: "ci-dell-fleet",
      incidentServiceId: "svc-endpoint",
      incidentEnvironment: null,
    },
    createdAt: "2024-01-15T00:00:00Z",
    updatedAt: "2026-12-12T11:00:00Z",
  },
];

/**
 * Expected CI names for all endpoints referenced by Incident seed relationships
 * (used to avoid overwriting or linking to a conflicting ID in saved localStorage).
 */
export const EXPECTED_INCIDENT_ENDPOINT_NAMES: Readonly<Record<string, string>> = {
  "CI-1007": "okta-enterprise-identity-tenant",
  ...Object.fromEntries(INCIDENT_SEED_CIS.map((ci) => [ci.id, ci.name])),
};

function namesMatch(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Idempotently appends missing CIs from INCIDENT_SEED_CIS without modifying or
 * deleting any existing CI. If an existing CI shares an ID with a different name,
 * skips it without overwriting and logs a console warning.
 */
export function mergeIncidentSeedCIs(existingCis: CIItem[]): {
  cis: CIItem[];
  addedCount: number;
  conflictedIds: string[];
} {
  const byId = new Map<string, CIItem>(existingCis.map((c) => [c.id, c]));
  const existingNames = new Set(existingCis.map((c) => c.name.trim().toLowerCase()));
  const additions: CIItem[] = [];
  const conflictedIds: string[] = [];

  for (const seed of INCIDENT_SEED_CIS) {
    const existingById = byId.get(seed.id);
    if (existingById) {
      if (!namesMatch(existingById.name, seed.name)) {
        conflictedIds.push(seed.id);
        console.warn(
          `[CMDB seed] Skipping ${seed.id} (${seed.name}): saved data already has ${seed.id} with a different name ("${existingById.name}"). Existing CI was preserved.`
        );
      }
      continue;
    }

    if (existingNames.has(seed.name.trim().toLowerCase())) {
      continue;
    }

    additions.push(seed);
    byId.set(seed.id, seed);
    existingNames.add(seed.name.trim().toLowerCase());
  }

  return {
    cis: additions.length > 0 ? [...existingCis, ...additions] : existingCis,
    addedCount: additions.length,
    conflictedIds,
  };
}

interface IncidentEdgeSpec {
  id: string;
  parentCiId: string; // dependent (downstream in Incident cis.js)
  childCiId: string;  // provider (upstream in Incident cis.js)
  criticalityWeight: CriticalityWeight;
  notes: string;
}

/**
 * 16 unique directed dependency edges derived from Incident `cis.js`
 * `upstreamIds` / `downstreamIds`. Uses CMDB's `"Depends on"` convention:
 * `parentCiId` depends on `childCiId` (direction: `"Downstream"`).
 */
export const INCIDENT_SEED_RELATIONSHIP_SPECS: readonly IncidentEdgeSpec[] = [
  {
    id: "REL-INC-001",
    parentCiId: "CI-2001",
    childCiId: "CI-2002",
    criticalityWeight: "Critical",
    notes: "Company-VPN-GW-01 depends on Airtel-MPLS-Core-IN backbone",
  },
  {
    id: "REL-INC-002",
    parentCiId: "CI-2001",
    childCiId: "CI-1007",
    criticalityWeight: "Critical",
    notes: "Company-VPN-GW-01 depends on Okta SSO for remote authentication",
  },
  {
    id: "REL-INC-003",
    parentCiId: "CI-2003",
    childCiId: "CI-2002",
    criticalityWeight: "High",
    notes: "Chennai-Branch-Router depends on Airtel-MPLS-Core-IN circuit",
  },
  {
    id: "REL-INC-004",
    parentCiId: "CI-2003",
    childCiId: "CI-2001",
    criticalityWeight: "High",
    notes: "Chennai-Branch-Router depends on Company-VPN-GW-01 IPsec hub",
  },
  {
    id: "REL-INC-005",
    parentCiId: "CI-2004",
    childCiId: "CI-2003",
    criticalityWeight: "High",
    notes: "Aruba-WLC-BLR-01 depends on Chennai-Branch-Router WAN uplink",
  },
  {
    id: "REL-INC-006",
    parentCiId: "CI-2004",
    childCiId: "CI-1007",
    criticalityWeight: "High",
    notes: "Aruba-WLC-BLR-01 depends on Okta SSO for 802.1X identity",
  },
  {
    id: "REL-INC-007",
    parentCiId: "CI-2005",
    childCiId: "CI-2006",
    criticalityWeight: "Critical",
    notes: "Web-Server-PRD-03 depends on Oracle-DB-Cluster-01",
  },
  {
    id: "REL-INC-008",
    parentCiId: "CI-2005",
    childCiId: "CI-1007",
    criticalityWeight: "High",
    notes: "Web-Server-PRD-03 depends on Okta SSO",
  },
  {
    id: "REL-INC-009",
    parentCiId: "CI-2008",
    childCiId: "CI-2006",
    criticalityWeight: "Critical",
    notes: "SAP-ERP-PRD-01 depends on Oracle-DB-Cluster-01",
  },
  {
    id: "REL-INC-010",
    parentCiId: "CI-2008",
    childCiId: "CI-2001",
    criticalityWeight: "High",
    notes: "SAP-ERP-PRD-01 depends on Company-VPN-GW-01 for branch access",
  },
  {
    id: "REL-INC-011",
    parentCiId: "CI-2009",
    childCiId: "CI-2006",
    criticalityWeight: "Critical",
    notes: "Payroll-Engine-PRD depends on Oracle-DB-Cluster-01",
  },
  {
    id: "REL-INC-012",
    parentCiId: "CI-2009",
    childCiId: "CI-2008",
    criticalityWeight: "High",
    notes: "Payroll-Engine-PRD depends on SAP-ERP-PRD-01",
  },
  {
    id: "REL-INC-013",
    parentCiId: "CI-2010",
    childCiId: "CI-2005",
    criticalityWeight: "Critical",
    notes: "Core-Banking-API-GW depends on Web-Server-PRD-03",
  },
  {
    id: "REL-INC-014",
    parentCiId: "CI-2010",
    childCiId: "CI-2001",
    criticalityWeight: "High",
    notes: "Core-Banking-API-GW depends on Company-VPN-GW-01",
  },
  {
    id: "REL-INC-015",
    parentCiId: "CI-2010",
    childCiId: "CI-1007",
    criticalityWeight: "Critical",
    notes: "Core-Banking-API-GW depends on Okta SSO",
  },
  {
    id: "REL-INC-016",
    parentCiId: "CI-2007",
    childCiId: "CI-1007",
    criticalityWeight: "Critical",
    notes: "Exchange-MBX-Cluster depends on Okta SSO",
  },
];

/**
 * Idempotently merges Incident seed relationships into `existing` without
 * modifying or deleting user edges.
 * - Skips any edge if either endpoint is missing from `cis`.
 * - Skips any edge (with a console warning) if an endpoint ID exists in `cis`
 *   with a different name than expected.
 */
export function mergeIncidentRelationships(
  existing: CIRelationship[],
  cis: CIItem[],
  now: Date = new Date()
): CIRelationship[] {
  const ciById = new Map<string, CIItem>(cis.map((c) => [c.id, c]));
  const existingIds = new Set(existing.map((r) => r.id));
  const existingTuples = new Set(
    existing.map((r) => `${r.parentCiId}|${r.relationshipType}|${r.childCiId}`)
  );
  const warnedConflictIds = new Set<string>();
  const nowIso = now.toISOString();

  const validateEndpoint = (id: string): CIItem | null => {
    const ci = ciById.get(id);
    if (!ci) return null;
    const expectedName = EXPECTED_INCIDENT_ENDPOINT_NAMES[id];
    if (expectedName && !namesMatch(ci.name, expectedName)) {
      if (!warnedConflictIds.has(id)) {
        warnedConflictIds.add(id);
        console.warn(
          `[CMDB seed] Skipping Incident relationships for ${id}: expected "${expectedName}", found "${ci.name}". Existing CI and relationships were left untouched.`
        );
      }
      return null;
    }
    return ci;
  };

  const toAppend: CIRelationship[] = [];
  for (const spec of INCIDENT_SEED_RELATIONSHIP_SPECS) {
    const parent = validateEndpoint(spec.parentCiId);
    const child = validateEndpoint(spec.childCiId);
    if (!parent || !child) continue;

    const tuple = `${parent.id}|Depends on|${child.id}`;
    if (existingIds.has(spec.id) || existingTuples.has(tuple)) continue;

    existingIds.add(spec.id);
    existingTuples.add(tuple);
    toAppend.push({
      id: spec.id,
      parentCiId: parent.id,
      parentCiName: parent.name,
      parentCiClass: parent.ciClass,
      childCiId: child.id,
      childCiName: child.name,
      childCiClass: child.ciClass,
      relationshipType: "Depends on",
      direction: "Downstream",
      criticalityWeight: spec.criticalityWeight,
      notes: spec.notes,
      createdAt: nowIso,
      source: "imported",
      status: "active",
    });
  }

  return toAppend.length > 0 ? [...existing, ...toAppend] : existing;
}
