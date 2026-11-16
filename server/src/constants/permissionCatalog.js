const permissionCatalog = [
  ["users:create-staff", "Create Staff User", "Users"],
  ["users:read", "View Users", "Users"],
  ["customers:create", "Create Customer", "Customers"],
  ["customers:read", "View Customers", "Customers"],
  ["customers:update", "Update Customer", "Customers"],
  ["reservations:create", "Create Reservation", "Reservations"],
  ["reservations:confirm", "Confirm Reservation", "Reservations"],
  ["reservations:check-in", "Check In Guest", "Reservations"],
  ["reservations:check-out", "Check Out Guest", "Reservations"],
].map(([key, name, module]) => ({ key, name, module, description: name }));

export default permissionCatalog;
