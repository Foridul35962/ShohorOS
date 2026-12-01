"use client"

import { useSelector } from "react-redux"

import { RootState } from "@/store/store"
import AdminDashboardView from "@/components/dashboard/AdminDashboardView"
import CitizenDashboardView from "@/components/dashboard/CitizenDashboardView"
import { DashboardLocked } from "@/components/dashboard/DashboardUi"
import ModeratorDashboardView from "@/components/dashboard/ModeratorDashboardView"
import OfficerDashboardView from "@/components/dashboard/OfficerDashboardView"
import ContractorDashboardView from "@/components/dashboard/ContractorDashboardView"
import StaffDashboardView from "@/components/dashboard/StaffDashboardView"
import InspectorDashboardView from "@/components/dashboard/InspectorDashboardView"

export default function DashboardPage() {
  const { user } = useSelector((state: RootState) => state.auth)
  if (!user) return null

  switch (user.role?.toLowerCase()) {
    case "citizen":
      return <CitizenDashboardView />
    case "moderator":
      return <ModeratorDashboardView />
    case "department-officer":
      return <OfficerDashboardView />
    case "city-admin":
      return <AdminDashboardView />
    case "contractor":
      return <ContractorDashboardView />
    case "project-staff":
      return <StaffDashboardView />
    case "inspector":
      return <InspectorDashboardView />
    default:
      return <DashboardLocked />
  }
}