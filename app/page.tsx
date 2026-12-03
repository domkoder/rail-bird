"use client";

import { useState } from "react";
import { Layout, LayoutContent } from "@astryxdesign/core/Layout";
import { Section } from "@astryxdesign/core/Section";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Card } from "@astryxdesign/core/Card";
import { Table } from "@astryxdesign/core/Table";

const themeRows = [
  { id: "theme", item: "Theme", value: "Stone (@astryxdesign/theme-stone)" },
  { id: "palette", item: "Palette", value: "Warm stone and slate neutrals" },
  { id: "type", item: "Typography", value: "Montserrat headings + Figtree body" },
  { id: "mode", item: "Color mode", value: "Follows system (light / dark)" },
];

const themeColumns = [
  { key: "item", header: "Property" },
  { key: "value", header: "Setting" },
];

export default function Page() {
  const [note, setNote] = useState("");
  const [lastAction, setLastAction] = useState("Ready to preview Stone theme");

  return (
    <Layout
      contentWidth={840}
      content={
        <LayoutContent role="main" padding={6}>
          <VStack gap={6}>
            <VStack gap={2}>
              <Heading level={1}>Stone Theme Preview</Heading>
              <Text color="secondary">
                Warm stone and slate surfaces with Montserrat headings and
                Figtree body copy.
              </Text>
            </VStack>

            <Section>
              <VStack gap={4}>
                <Heading level={2}>Interactive Controls</Heading>
                <TextInput
                  label="Sample input"
                  placeholder="Type something to verify input spacing and focus ring..."
                  value={note}
                  onChange={setNote}
                  hasClear
                />
                <HStack gap={2} wrap="wrap">
                  <Button
                    label="Primary"
                    variant="primary"
                    onClick={() =>
                      setLastAction(
                        note
                          ? `Submitted "${note}" with Primary action`
                          : "Triggered Primary action",
                      )
                    }
                  />
                  <Button
                    label="Secondary"
                    variant="secondary"
                    onClick={() => setLastAction("Triggered Secondary action")}
                  />
                  <Button
                    label="Ghost"
                    variant="ghost"
                    onClick={() => setLastAction("Triggered Ghost action")}
                  />
                  <Button
                    label="Reset"
                    variant="destructive"
                    onClick={() => {
                      setNote("");
                      setLastAction("Cleared input and reset state");
                    }}
                  />
                </HStack>
                <Text type="supporting" color="secondary">
                  {lastAction}
                </Text>
              </VStack>
            </Section>

            <Card>
              <VStack gap={2}>
                <Heading level={3}>Card Surface</Heading>
                <Text color="secondary">
                  Verifies card elevation, border contrast, and internal padding
                  under the Stone theme cascade layers.
                </Text>
              </VStack>
            </Card>

            <VStack gap={2}>
              <Heading level={2}>Active Theme Configuration</Heading>
              <Table
                data={themeRows}
                columns={themeColumns}
                idKey="id"
                hasHover
              />
            </VStack>
          </VStack>
        </LayoutContent>
      }
    />
  );
}
