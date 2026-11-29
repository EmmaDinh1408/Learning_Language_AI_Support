import { chooseBranch } from "./handler.ts";

Deno.serve((request) => chooseBranch(request, (name) => Deno.env.get(name)));
