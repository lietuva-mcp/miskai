import type { ToolAnnotations } from '#mcp/protocol'
import type { Tool } from '#mcp/server'
import { EXAMPLE_PARCEL, parcelFrom } from '#miskai/parcel'
import { type FellingPermits, MAX_PERMITS } from '#miskai/permits'

const READ_ONLY: Omit<ToolAnnotations, 'title'> = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
}

export function permitsByParcelTool(permits: FellingPermits): Tool {
  return {
    name: 'miskai_permits_by_parcel',
    description:
      'Felling permits (leidimai kirsti mišką) on one cadastral land parcel, from the State Forest Service ' +
      "(Valstybinė miškų tarnyba)'s open statistics of permits since 2005. Each permit with its series and " +
      'number, the forest enterprise and forest district (girininkija) it is in, the territory and the ' +
      'territorial unit that issued it, the days it was issued or extended, and the forest quarters and plots ' +
      'it covers, each plot with its measures: the kind of cutting or other work (such as "Plynas kirtimas") ' +
      'and its group (such as "Pagrindiniai kirtimai") and the area in hectares. Names are in Lithuanian, as ' +
      'the service writes them. The open data is a snapshot, not the live register (kirtleidimai.amvmt.lt): ' +
      'data_updated is the day it last changed, and it holds an issue or extension day for few permits (as of ' +
      'November 2026, only those issued or extended from January 2022 to January 2023); for the rest it does ' +
      'not say when they were issued or until when they are valid. Some permits list no plots, and some plots ' +
      'no measure; forest_enterprise, forest_district and plot_part are null where the data names none. Quarter numbers are as the permit wrote them, for nearly all in the numbering in force until ' +
      'the end of 2022, before forest quarters were renumbered. Notices ' +
      `(pranešimai) carry no parcel and are not found here. Up to ${MAX_PERMITS} permits; the dated newest first.`,
    inputSchema: {
      type: 'object',
      properties: {
        parcel: {
          type: 'string',
          description: `The parcel's cadastral number, such as ${EXAMPLE_PARCEL}, or its 12 digits.`,
        },
      },
      required: ['parcel'],
    },
    annotations: { title: 'Felling permits on a parcel', ...READ_ONLY },
    async handle(args, signal) {
      const answer = await permits.onParcel(parcelFrom(args), signal)
      return [{ type: 'text', text: JSON.stringify(answer) }]
    },
  }
}
