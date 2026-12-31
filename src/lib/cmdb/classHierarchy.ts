import type { CIClass, CIItem } from "../../types/cmdb";

export interface ClassSchemaNode {
  id: string;
  className: string; // Technical ServiceNow-compatible class name (cmdb_ci_*)
  label: string;
  path: string;
  directCiClasses: readonly CIClass[];
  attributes: readonly string[];
  children?: readonly ClassSchemaNode[];
}

export interface ResolvedClassFilter {
  node: ClassSchemaNode;
  classNames: string[];
  ciClasses: CIClass[];
  isRoot: boolean;
  isParentWithSubclasses: boolean;
}

export const CLASS_HIERARCHY_TREE: readonly ClassSchemaNode[] = [
  {
    id: "cmdb_ci",
    className: "cmdb_ci",
    label: "Base Configuration Item",
    path: "cmdb_ci",
    directCiClasses: [],
    attributes: [
      "name",
      "sys_class_name",
      "operational_status",
      "lifecycle_status",
      "owner",
      "support_group",
      "environment",
      "business_criticality",
    ],
    children: [
      {
        id: "cmdb_ci_hardware",
        className: "cmdb_ci_hardware",
        label: "Hardware & Physical",
        path: "cmdb_ci > cmdb_ci_hardware",
        directCiClasses: ["Storage"],
        attributes: [
          "serial_number",
          "asset_tag",
          "mac_address",
          "vendor",
          "model",
          "location",
          "warranty_expiration",
        ],
        children: [
          {
            id: "cmdb_ci_server",
            className: "cmdb_ci_server",
            label: "Server & Virtual Machine",
            path: "cmdb_ci > cmdb_ci_hardware > cmdb_ci_server",
            directCiClasses: ["Server/VM"],
            attributes: ["os", "os_version", "cpu_count", "ram", "disk_space", "fqdn"],
          },
          {
            id: "cmdb_ci_network_switch",
            className: "cmdb_ci_network_switch",
            label: "Network Switch & Router",
            path: "cmdb_ci > cmdb_ci_hardware > cmdb_ci_network_switch",
            directCiClasses: ["Network Device", "Network"],
            attributes: ["port_count", "ip_address", "firmware_version", "default_gateway"],
          },
          {
            id: "cmdb_ci_security_device",
            className: "cmdb_ci_security_device",
            label: "Security Devices",
            path: "cmdb_ci > cmdb_ci_hardware > cmdb_ci_security_device",
            directCiClasses: ["Security Devices"],
            attributes: ["ip_address", "firmware_version", "security_zone", "policy_profile"],
          },
          {
            id: "cmdb_ci_endpoint",
            className: "cmdb_ci_endpoint",
            label: "Endpoint Devices",
            path: "cmdb_ci > cmdb_ci_hardware > cmdb_ci_endpoint",
            directCiClasses: ["Endpoint"],
            attributes: ["hostname", "os", "os_version", "serial_number", "asset_tag", "assigned_to", "location"],
          },
        ],
      },
      {
        id: "cmdb_ci_appl",
        className: "cmdb_ci_appl",
        label: "Application & Software",
        path: "cmdb_ci > cmdb_ci_appl",
        directCiClasses: ["Application"],
        attributes: ["application_type", "version", "install_directory"],
        children: [
          {
            id: "cmdb_ci_database",
            className: "cmdb_ci_database",
            label: "Database Instance",
            path: "cmdb_ci > cmdb_ci_appl > cmdb_ci_database",
            directCiClasses: ["Database"],
            attributes: ["engine", "port", "storage_size_gb", "collation", "backup_schedule"],
          },
        ],
      },
      {
        id: "cmdb_ci_cloud",
        className: "cmdb_ci_cloud",
        label: "Cloud & Virtual Infrastructure",
        path: "cmdb_ci > cmdb_ci_cloud",
        directCiClasses: ["Cloud Resource", "Container/Pod"],
        attributes: ["provider", "region", "arn", "account_id"],
      },
      {
        id: "cmdb_ci_service",
        className: "cmdb_ci_service",
        label: "Business & SaaS Services",
        path: "cmdb_ci > cmdb_ci_service",
        directCiClasses: ["Business Service", "Service Offering", "SaaS Subscription"],
        attributes: ["service_owner", "availability_target", "rto_minutes", "sla_reference"],
      },
    ],
  },
];

export function findClassNode(
  classNameOrId: string | null | undefined,
  nodes: readonly ClassSchemaNode[] = CLASS_HIERARCHY_TREE
): ClassSchemaNode | null {
  if (!classNameOrId) return null;
  const target = classNameOrId.trim().toLowerCase();
  if (!target) return null;

  for (const node of nodes) {
    if (
      node.className.toLowerCase() === target ||
      node.id.toLowerCase() === target
    ) {
      return node;
    }
    if (node.children && node.children.length > 0) {
      const found = findClassNode(target, node.children);
      if (found) return found;
    }
  }
  return null;
}

function collectDescendants(
  node: ClassSchemaNode,
  classNames: string[],
  ciClasses: Set<CIClass>
): void {
  classNames.push(node.className);
  for (const cls of node.directCiClasses) {
    ciClasses.add(cls);
  }
  if (node.children) {
    for (const child of node.children) {
      collectDescendants(child, classNames, ciClasses);
    }
  }
}

/**
 * Resolves a technical class name (e.g. "cmdb_ci_hardware") to its schema node
 * plus all descendant technical class names and CIClass values.
 * Returns null if the class name is unknown.
 */
export function resolveClassAndDescendants(
  className: string | null | undefined,
  tree: readonly ClassSchemaNode[] = CLASS_HIERARCHY_TREE
): ResolvedClassFilter | null {
  const node = findClassNode(className, tree);
  if (!node) return null;

  const classNames: string[] = [];
  const ciClassesSet = new Set<CIClass>();
  collectDescendants(node, classNames, ciClassesSet);

  return {
    node,
    classNames,
    ciClasses: Array.from(ciClassesSet),
    isRoot: node.className === "cmdb_ci",
    isParentWithSubclasses: Boolean(node.children && node.children.length > 0),
  };
}

export function matchesResolvedClass(
  ci: Pick<CIItem, "ciClass" | "sys_class_name">,
  resolved: ResolvedClassFilter
): boolean {
  if (resolved.isRoot) return true;
  if (resolved.ciClasses.includes(ci.ciClass)) return true;
  if (
    ci.sys_class_name &&
    resolved.classNames.some((cn) => cn.toLowerCase() === ci.sys_class_name?.toLowerCase())
  ) {
    return true;
  }
  return false;
}

export function countCIsForClassNode(
  cis: readonly Pick<CIItem, "ciClass" | "sys_class_name">[],
  className: string
): number {
  const resolved = resolveClassAndDescendants(className);
  if (!resolved) return 0;
  if (resolved.isRoot) return cis.length;
  return cis.filter((ci) => matchesResolvedClass(ci, resolved)).length;
}
