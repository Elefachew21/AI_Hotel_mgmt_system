import Customer from "../models/Customer.js";
const createCustomer = async (data) => {
    return Customer.create(data);

}
const getCustomers = async ({ page = 1, limit = 25, search = "" } = {}) => {
    const currentPage = Math.max(Number.parseInt(page, 10) || 1, 1);
    const pageSize = Math.min(Math.max(Number.parseInt(limit, 10) || 25, 1), 100);
    const normalizedSearch = typeof search === "string" ? search.trim().slice(0, 100) : "";
    const filter = normalizedSearch ? {
        $or: [
            { firstName: { $regex: normalizedSearch, $options: "i" } },
            { lastName: { $regex: normalizedSearch, $options: "i" } },
            { email: { $regex: normalizedSearch, $options: "i" } },
            { phone: { $regex: normalizedSearch, $options: "i" } },
        ],
    } : {};
    const skip = (currentPage - 1) * pageSize;
    const [customers, total] = await Promise.all([
        Customer.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(pageSize),
        Customer.countDocuments(filter),
    ]);
    return { customers, pagination: { currentPage, pageSize, total, totalPages: Math.ceil(total / pageSize), hasNextPage: currentPage * pageSize < total, hasPreviousPage: currentPage > 1 } };
}
const getCustomerById = async (customerId) => {
    return Customer.findById(customerId);
};
const updateCustomer = async (customerId, data) => {
    return Customer.findByIdAndUpdate(
        customerId,
        data,
        {
            new: true,
            runValidators: true

        }
    );

};

export {createCustomer,getCustomers,getCustomerById,updateCustomer}
