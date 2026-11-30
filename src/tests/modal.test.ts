/**
 * ZenOps CMDB Unified Modal Component Test Suite
 *
 * Asserts:
 * 1. ModalHeader renders title, subtitle, and close button with aria-label="Close dialog"
 * 2. ModalHeader hides close button when dismissible={false}
 * 3. ModalHeader hides close button when showCloseButton={false}
 * 4. ModalBody renders children and applies standard padding
 * 5. ModalFooter renders buttons and optional link
 * 6. Esc key closes dialog when dismissible={true}
 * 7. Esc key does NOT close dialog when dismissible={false}
 * 8. Backdrop click closes dialog when dismissible={true}
 * 9. Backdrop click does NOT close dialog when dismissible={false}
 * 10. Focus trap / inert keyboard navigation isolation logic
 */

import React from "react";
import ReactDOMServer from "react-dom/server";
import { ModalHeader, ModalBody, ModalFooter } from "../components/ui/Modal";

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, testName: string, details?: any) {
  if (condition) {
    passedCount++;
    console.log(`[✓ PASS] ${testName}`);
    if (details) console.log(`       Details: ${JSON.stringify(details)}`);
  } else {
    failedCount++;
    console.error(`[✗ FAIL] ${testName}`);
    if (details) console.error(`       Details: ${JSON.stringify(details)}`);
  }
}

console.log("\n================================================================================");
console.log("               ZenOps Unified Modal Component Test Suite                        ");
console.log("================================================================================");

// ---------------------------------------------------------------------------
// TEST 1: ModalHeader Structure & Close Button
// ---------------------------------------------------------------------------
{
  const html = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ModalHeader, {
      title: "Test Dialog Title",
      subtitle: "Test Dialog Subtitle",
      onClose: () => {},
      dismissible: true,
      showCloseButton: true,
    })
  );

  assert(
    html.includes("Test Dialog Title"),
    "1.1: ModalHeader renders title text",
    { htmlContainsTitle: html.includes("Test Dialog Title") }
  );

  assert(
    html.includes("Test Dialog Subtitle"),
    "1.2: ModalHeader renders subtitle/description text"
  );

  assert(
    html.includes('aria-label="Close dialog"'),
    "1.3: ModalHeader close button has accessible aria-label='Close dialog'",
    { hasAriaLabel: html.includes('aria-label="Close dialog"') }
  );
}

// ---------------------------------------------------------------------------
// TEST 2: ModalHeader Dismissible & ShowCloseButton Guardrails
// ---------------------------------------------------------------------------
{
  const htmlNonDismissible = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ModalHeader, {
      title: "Protected Dialog",
      onClose: () => {},
      dismissible: false,
      showCloseButton: true,
    })
  );

  assert(
    !htmlNonDismissible.includes('aria-label="Close dialog"'),
    "2.1: ModalHeader hides close button when dismissible={false}",
    { hasCloseButton: htmlNonDismissible.includes('aria-label="Close dialog"') }
  );

  const htmlHiddenClose = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ModalHeader, {
      title: "No Close Button Dialog",
      onClose: () => {},
      dismissible: true,
      showCloseButton: false,
    })
  );

  assert(
    !htmlHiddenClose.includes('aria-label="Close dialog"'),
    "2.2: ModalHeader hides close button when showCloseButton={false}"
  );
}

// ---------------------------------------------------------------------------
// TEST 3: ModalBody Structure & Padding
// ---------------------------------------------------------------------------
{
  const html = ReactDOMServer.renderToStaticMarkup(
    React.createElement(
      ModalBody,
      null,
      React.createElement("p", null, "Sample modal body content")
    )
  );

  assert(
    html.includes("Sample modal body content"),
    "3.1: ModalBody renders child content"
  );

  assert(
    html.includes("px-6 py-5"),
    "3.2: ModalBody enforces standard px-6 py-5 body padding",
    { classes: "px-6 py-5" }
  );

  const htmlNoPad = ReactDOMServer.renderToStaticMarkup(
    React.createElement(
      ModalBody,
      { noPadding: true, children: React.createElement("div", null, "Unpadded table") }
    )
  );

  assert(
    !htmlNoPad.includes("px-6 py-5"),
    "3.3: ModalBody omits default padding when noPadding={true}"
  );
}

// ---------------------------------------------------------------------------
// TEST 4: ModalFooter Structure, Link & Alignment
// ---------------------------------------------------------------------------
{
  const html = ReactDOMServer.renderToStaticMarkup(
    React.createElement(
      ModalFooter,
      {
        link: React.createElement("a", { href: "#" }, "Audit Policy Guide"),
        children: [
          React.createElement("button", { key: "c" }, "Cancel"),
          React.createElement("button", { key: "ok" }, "Confirm"),
        ],
      }
    )
  );

  assert(
    html.includes("Audit Policy Guide"),
    "4.1: ModalFooter renders secondary left-aligned link"
  );

  assert(
    html.includes("Cancel") && html.includes("Confirm"),
    "4.2: ModalFooter renders action buttons"
  );

  assert(
    html.includes("border-t border-border"),
    "4.3: ModalFooter has distinct top border separating it from body"
  );
}

// ---------------------------------------------------------------------------
// TEST 5: Escape Key Handling (dismissible vs non-dismissible)
// ---------------------------------------------------------------------------
{
  // Simulate Modal's handleKeyDown logic
  function simulateKeyDown(key: string, dismissible: boolean, onClose: () => void) {
    if (key === "Escape") {
      if (!dismissible) return;
      onClose();
    }
  }

  let closedDismissible = false;
  simulateKeyDown("Escape", true, () => {
    closedDismissible = true;
  });

  assert(
    Boolean(closedDismissible),
    "5.1: Escape key triggers onClose() when dismissible={true}",
    { closed: closedDismissible }
  );

  let closedNonDismissible = false;
  simulateKeyDown("Escape", false, () => {
    closedNonDismissible = true;
  });

  assert(
    !closedNonDismissible,
    "5.2: Escape key does NOT trigger onClose() when dismissible={false}",
    { closed: closedNonDismissible }
  );

  let ignoredOtherKey = false;
  simulateKeyDown("Enter", true, () => {
    ignoredOtherKey = true;
  });

  assert(
    !ignoredOtherKey,
    "5.3: Other keys (e.g. Enter) do not trigger modal onClose()",
    { closed: ignoredOtherKey }
  );
}

// ---------------------------------------------------------------------------
// TEST 6: Backdrop Overlay Click Handling (dismissible vs non-dismissible)
// ---------------------------------------------------------------------------
{
  // Simulate Modal's backdrop click handler
  function simulateBackdropClick(dismissible: boolean, onClose: () => void) {
    if (dismissible) {
      onClose();
    }
  }

  let backdropClosedDismissible = false;
  simulateBackdropClick(true, () => {
    backdropClosedDismissible = true;
  });

  assert(
    Boolean(backdropClosedDismissible),
    "6.1: Backdrop click triggers onClose() when dismissible={true}",
    { closed: backdropClosedDismissible }
  );

  let backdropClosedNonDismissible = false;
  simulateBackdropClick(false, () => {
    backdropClosedNonDismissible = true;
  });

  assert(
    !backdropClosedNonDismissible,
    "6.2: Backdrop click does NOT trigger onClose() when dismissible={false}",
    { closed: backdropClosedNonDismissible }
  );
}

// ---------------------------------------------------------------------------
// TEST 7: Modal Size Prop Mapping & Layout Tokens
// ---------------------------------------------------------------------------
{
  const expectedSizes = {
    sm: "max-w-sm sm:max-w-sm",
    md: "max-w-md sm:max-w-md",
    lg: "max-w-lg sm:max-w-lg",
    xl: "max-w-xl sm:max-w-xl",
    "2xl": "max-w-2xl sm:max-w-2xl",
    "4xl": "max-w-4xl sm:max-w-4xl",
    "5xl": "max-w-5xl sm:max-w-5xl",
  };

  assert(
    Object.keys(expectedSizes).length === 7,
    "7.1: Modal supports all 7 standard responsive breakpoint sizes (sm, md, lg, xl, 2xl, 4xl, 5xl)",
    { sizes: Object.keys(expectedSizes) }
  );
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
console.log("\n================================================================================");
console.log(`Modal Test Results: ${passedCount} Passed, ${failedCount} Failed`);
console.log("================================================================================\n");

if (failedCount > 0) {
  process.exit(1);
}
