import { getDelegationPolicyForActor, listDelegationPolicies, saveDelegationPolicy } from "../services/delegationPolicy.service.js";

const listDelegationPoliciesController = async (req, res, next) => { try { return res.json({ success: true, data: await listDelegationPolicies(req.user.id || req.user._id) }); } catch (error) { return next(error); } };
const getCurrentDelegationPolicyController = async (req, res, next) => { try { return res.json({ success: true, data: await getDelegationPolicyForActor(req.user.id || req.user._id) }); } catch (error) { return next(error); } };

const saveDelegationPolicyController = async (req, res, next) => {
  try {
    const actorId = req.user.id || req.user._id;

    const policy = await saveDelegationPolicy({
      actorId,
      actorRoleId: req.body.actorRoleId,
      delegablePermissionIds: req.body.delegablePermissionIds,
      isActive: req.body.isActive,
      requestId: req.id ?? null,
    });

    return res.status(200).json({
      message: "Delegation policy saved successfully",
      data: policy,
    });
  } catch (error) {
    next(error);
  }
};

export { saveDelegationPolicyController, listDelegationPoliciesController, getCurrentDelegationPolicyController };
