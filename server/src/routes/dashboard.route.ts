import express from "express"
import * as controller from "../controller/dashboard.controller.js"
import protect from "../middlewares/protect.js"
import isModerator from "../middlewares/isModerator.js"
import isOfficer from "../middlewares/isOfficer.js"
import isAdmin from "../middlewares/isAdmin.js"
import isContractor from "../middlewares/isContractor.js"
import isStaff from "../middlewares/isStaff.js"
import isInspector from "../middlewares/isInspector.js"

const dashboardRouter = express.Router()

dashboardRouter.get('/citizen', protect, controller.citizenDashboard)
dashboardRouter.get('/moderator', protect, isModerator, controller.moderatorDashboard)
dashboardRouter.get('/officer', protect, isOfficer, controller.departmentOfficerDashboard)
dashboardRouter.get('/city-admin', protect, isAdmin, controller.cityAdminDashboard)
dashboardRouter.get('/contractor', protect, isContractor, controller.contractorDashboard)
dashboardRouter.get('/staff', protect, isStaff, controller.staffDashboard)
dashboardRouter.get('/inspector', protect, isInspector, controller.inspectorDashboard)

export default dashboardRouter