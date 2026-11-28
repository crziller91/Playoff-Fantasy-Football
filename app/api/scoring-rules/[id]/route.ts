import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/apiAuth";

// PUT handler: Update a single scoring rule by ID
export async function PUT(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
    try {
        const denied = await requirePermission("admin");
        if (denied) return denied;

        const { id } = await params;
        const ruleId = parseInt(id);
        if (isNaN(ruleId)) {
            return NextResponse.json(
                { error: "Invalid rule ID" },
                { status: 400 }
            );
        }

        // Check if rule exists
        const rule = await prisma.scoringRule.findUnique({
            where: { id: ruleId },
        });

        if (!rule) {
            return NextResponse.json(
                { error: "Scoring rule not found" },
                { status: 404 }
            );
        }

        // Parse request body
        const { value } = await request.json();

        // Validate input
        if (value === undefined || isNaN(Number(value))) {
            return NextResponse.json(
                { error: "Invalid value: must be a number" },
                { status: 400 }
            );
        }

        // Update the rule
        const updatedRule = await prisma.scoringRule.update({
            where: { id: ruleId },
            data: {
                value: Number(value),
            },
        });

        return NextResponse.json(updatedRule);
    } catch (error) {
        console.error("Error updating scoring rule:", error);
        return NextResponse.json(
            { error: "Failed to update scoring rule" },
            { status: 500 }
        );
    }
}