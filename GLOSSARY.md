# Ironfront

An original real-time strategy game: two sides gather Ore, build a base, train units and fight until one side has no buildings left.

## The match

**Match**:
One game from start to victory or defeat, played on one Map by two Players.
_Avoid_: Game, round, level, mission

**Player**:
One side in a Match, controlled either by the person playing or by the Computer Opponent. Every Building and Unit belongs to exactly one Player.
_Avoid_: Team, faction, army, side

**Computer Opponent**:
The Player whose decisions are made by the game. Once its first wave has set off it keeps a set share of its army as Tanks and as Rocket Gunners (tuning: `OPPONENT.tankShare`, `OPPONENT.rocketGunnerShare`), and each wave takes the same share of itself from those waiting at home; the Rocket Gunners Board its Troop Carrier with the Riflemen. It never sends a wave at a Wall: a wave is sent at Buildings that count toward Victory. A wave Unit attacks a Wall only when it stands idle short of its goal and the Opponent has seen no way round, or when it has ended short of the same goal twice (tuning: `OPPONENT.wallDoubtStands`) and no way leads there over ground the Opponent sees at that moment, whatever it remembers. The Wall is the first one it knows of on the shortest route from where the Unit stands. A Unit that has ended short twice and knows no Wall on that route goes to the first Cell of it that is out of sight, to see what stands there, and to no Cell twice until a Wall the wave attacked is down or the next wave sets off; with none left to look at it is sent at its goal again. Once a Wall the wave attacked is down, the wave goes on.
_Avoid_: AI, bot, enemy, CPU

**Arsenal**:
The kinds the Computer Opponent mixes into its army beside its Riflemen and Raiders, each with the share of its army it keeps as that kind: the Tank and the Rocket Gunner. The shares are the tuning file's (`OPPONENT.tankShare`, `OPPONENT.rocketGunnerShare`) unless an Opponent is made with its own; with every share at 0 it trains and sends neither kind, and plays as it did before it knew of them. One list names the kinds, for what it trains and for what a wave takes along.
_Avoid_: Loadout, army mix, composition

**Parking Cell**:
The Cell near its HQ, to one side of where its new Units gather, on which the Computer Opponent keeps a Troop Carrier that is not out with an attack. Standing there it is out of reach of the Medics and Mechanics it would otherwise Collect, and it is where the Infantry of a wave about to attack (Riflemen and Rocket Gunners) Board it. One that stops very near it at the end of its first Drive there counts as parked, since other Units may stand on the Cell itself (tuning: `OPPONENT.parkedWithinCells`). One that finds no way onto it, and so stops short of it twice, counts as parked where it stopped within a wider distance, about as far as the rally point is (tuning: `OPPONENT.parkedNoWayCells`). One that stopped farther off than that, as one recalled from an attack can, is not Boarded where it stands: it is sent to its Parking Cell again every so often (tuning: `OPPONENT.parkAgainTicks`).
_Avoid_: Garage, depot, bay, parking spot

**Tick**:
One fixed step of game time. The Match advances only in whole Ticks, at a fixed rate.
_Avoid_: Frame, turn, update

**Command**:
An order a Player gives, such as move, attack, Attack-move, Tend, Board, Unload, harvest, build, train or Sell. The person playing and the Computer Opponent give the same Commands.
_Avoid_: Action, input, order

**Attack-move**:
A Command that sends Units to a Cell and has them stop to fight any enemy that comes into weapon range on the way, then carry on. They do not leave their route to chase.
_Avoid_: Aggressive move, a-move, assault

**Tend**:
A Command that sends support Units to one of the Player's own Units or Buildings to restore its health. Each Unit that can help the target walks until it is beside it and works until it is at full health, is gone, has moved too far off, or a new Command arrives. A Unit that cannot help that target ignores the Command, and a Tend on a target already at full health is rejected. An idle support Unit Tends the nearest target it can help by itself, but only one that is standing still, so it does not trail a marching group.
_Avoid_: Assist, support (as a Command), treat, fix

**Sell**:
A Command that gives up one of the Player's own Buildings for half its cost in Credits, rounded down (tuning: `SELL.refundShare`), whatever its health. The Building is gone on the Command, with no countdown and no way back: its Cells are free, and Units still queued in it are refunded in full. The HQ cannot be sold. A sold Building is not a destroyed one: it leaves no rubble and raises no alert, though a Player whose last Building is sold has lost the Match all the same.
_Avoid_: Scrap, salvage, demolish, recycle, refund (the Credits that come back are the refund; the Command is Sell)

**Seek radius**:
How far an idle support Unit looks, every so often, for a target to Tend by itself: an own Unit or Building below full health that it can help and that is standing still. To a Building it is measured from the nearest point of the footprint.
_Avoid_: Aggro range, scan range, auto-heal range

**Leash**:
How far the target of a Tend may move before the support Unit gives up on it and stands idle. It is measured from the straight line between where the target and the support Unit were when the Tend began, not from where the support Unit is now. Buildings never move, so it only matters for Units.
_Avoid_: Tether, chase range, follow distance

**Tend back-off**:
The wait after a support Unit found no way to a target: until it is over, the Unit does not go to that target by itself, though it still goes to others. Each target has its own, a Tend Command is always tried whatever the back-off, and getting into a Troop Carrier ends them all.
_Avoid_: Cooldown, blacklist, retry timer

**Leave-alone time**:
The Computer Opponent's own wait after it took one of its support Units to have no way to a target (tuning: `OPPONENT.leaveAloneTicks`). Until it is over, a Mechanic gets no Tend Command onto that Building, and a hurt Unit does not keep that Medic away from the rally point. The Opponent keeps it in its own notes, one for each support Unit and target, from what its view shows: a Mechanic that has stopped where it cannot be at work on its Building, or a Medic that has had nothing else to do and still has not set off to a hurt Unit standing still within its seek radius (tuning: `OPPONENT.medicGiveUpTicks`). It is not the Tend back-off, which is the support Unit's own wait and never holds up a Tend Command.
_Avoid_: Tend back-off (for this wait), cooldown, blacklist, retry timer

**Board**:
A Command that sends Infantry to one of the Player's own Troop Carriers to get in. Each walks until it is in a Cell touching the Troop Carrier's and becomes a Passenger if there is room; with no room it stops beside it. Vehicles ignore the Command.
_Avoid_: Load, embark, enter, mount, garrison

**Unload**:
A Command that has every Passenger of a Troop Carrier get out onto a free Cell beside it, nearest first; a Passenger with no free Cell stays inside. The Command is rejected when none of the Troop Carriers holds a Passenger. A Troop Carrier that loses health Unloads by itself on that Tick. Units that get out are idle. (A Harvester emptying its Ore at a Refinery is not this.)
_Avoid_: Disembark, deploy, drop off, eject, evacuate

**Collecting**:
What a Troop Carrier does, once, on the Tick it stops at the end of a Drive that was long enough (more than `TROOP_CARRIER.collectAfterCells` in the tuning) and on which it had no Passenger inside: idle Infantry of its own Player within the Collecting radius (tuning: `TROOP_CARRIER.collectRadius`) become its Passengers from where they stand, nearest first and lowest id first among those as near as each other, until it is full. It takes only Units that have a short way on foot to a Cell touching its own (tuning: `TROOP_CARRIER.collectWalk`), so none across water or behind a wall. No Command asks for it, and a Unit it takes is shown and heard getting in exactly as one that Boards. A Troop Carrier that stands takes nobody, so Units that got out, and Units sent beside a parked one, stay on the Map until it has driven off empty and has stopped again that far away; sent to the Cell it stands on, nudged a Cell along, or sent somewhere it has no way to, it has not gone far enough. Long enough is more than the Collecting radius and the farthest a Unit that gets out stands from it together (tuning: `TROOP_CARRIER.collectAfterCells`, which is worked out as that sum), so whichever way it drives off from the Units it put out, a stop that takes anyone is beyond all of them. It also remembers every place it put Passengers out until it stands, off its Drive, that far from the place, and takes nobody at a stop nearer one of them than that: an Unload that left some inside and a later one elsewhere, or a nudge and then a long Drive, do not bring those Units back in. A Drive that ends with a Passenger inside ends without it, and so does a stop on a Tick it lost health.
_Avoid_: Auto-load, auto-board, pick-up mode

**Drive**:
What a Troop Carrier is on from when it sets off on a move or an Attack-move until it stands again or is given any other Command, a stop Command included. A move or Attack-move Command given while it is on its way, to the same Cell or another, sends the same Drive on and does not begin a new one. An Unload on the way that leaves it empty, by a Command or because it lost health, does begin a new one, from where it is. Its length is the straight line from where it began to where it ends, so a Drive far out and back to about where it began is a short one, and ends without Collecting.
_Avoid_: Trip, journey, leg, run

**Victory**:
The end of a Match when the other Player has no Buildings left. Walls do not count: a Player whose only Buildings left are Walls has lost.
_Avoid_: Win condition

## The map

**Map**:
The battlefield: a grid of Cells with terrain, Ore Fields and each Player's starting position.
_Avoid_: Level, scenario, world

**Cell**:
One square of the Map grid. Terrain, Ore and Building footprints are measured in Cells.
_Avoid_: Tile, square

**Fog of War**:
What a Player cannot currently see. Cells never seen are **Unexplored**; Cells seen before but not seen now are **Fogged** and show terrain and Buildings as last seen, but no Units.
_Avoid_: Shroud, darkness, vision

## Economy

**Ore**:
The one harvestable resource, found in Ore Fields on the Map.
_Avoid_: Resource, crystal, minerals

**Ore Field**:
A group of Cells holding Ore. Each Cell's Ore runs out as it is harvested.

**Credits**:
A Player's money. Harvesters turn Ore into Credits at a Refinery, and Players spend Credits to build and train.
_Avoid_: Money, cash, funds, gold

## Buildings

**Building**:
A structure a Player places on the Map. It occupies a fixed footprint of Cells and never moves.
_Avoid_: Structure

**HQ**:
The Building each Player starts with. It builds the other Buildings.
_Avoid_: Construction yard, base, command center

**Refinery**:
The Building where Harvesters unload Ore for Credits.

**Barracks**:
The Building that trains Riflemen and Rocket Gunners.

**Vehicle Factory**:
The Building that trains Raiders, Harvesters, Mechanics, Troop Carriers and Tanks.
_Avoid_: War factory, factory

**Turret**:
A defensive Building that attacks enemy Units in range by itself.
_Avoid_: Tower, defense

**Hospital**:
A Building the HQ builds, for the care of hurt Units. It trains Medics.
_Avoid_: Infirmary, clinic, med bay, field hospital

**Power Plant**:
A Building the HQ builds that supplies Power. It trains nothing and is unarmed.
_Avoid_: Generator, reactor, power station

**Wall**:
A cheap Building of one Cell that the HQ builds to close a gap. It blocks every Unit, its own Player's too, and shots pass over it. It differs from other Buildings in five ways, each a number in the tuning file (`BUILDING_TRAITS`) and none a list of kinds: it does not count toward Victory; Units and Turrets never pick it as a target by themselves, though an attack Command on it works; no other Building may be placed by counting its gap from a Wall; a Wall itself may be placed farther from an own Building that is not a Wall than other Buildings may; and it is laid in a Wall line. It neither supplies nor draws Power, trains nothing and is unarmed. In every other way it is a Building: a Mechanic Repairs it, it can be sold, and under Fog of War it shows as last seen. Walls of one Player in Cells that touch along a side are drawn joined.
_Avoid_: Fence, barrier, barricade, fortification, sandbags

**Wall line**:
Several Walls placed by one place Command that names a start Cell and an end Cell. The line runs from the start along its row or its column, whichever the end is farther along (the row when it is as far along both). The first Wall is the one the HQ built and is paid for already; each further Wall costs a Wall's price when it is placed. The line is planned from the Player's view alone, by one rule for the preview and the Command, so the Command plans and charges exactly what was shown. The plan stops at the first Cell that, as far as the Player knows, cannot take a Wall or cannot be paid for, and nothing is planned beyond it. When the first Cell cannot take a Wall the Command is rejected and nothing is placed or charged. A start and end in one Cell is a line of one. A Wall of the plan that meets a Building the Player could not see is a blocked placement: that Wall alone is not placed and its price comes back, the first Wall's too, and the Walls after it are placed all the same, so a line can have a gap there.
_Avoid_: Wall drag, wall run, chain, segment (a Wall of the line is a Wall)

**Blocked placement**:
A Building that did not appear where a place Command put it. Whether a Building may be placed is decided from the placing Player's view and nothing else, so a spot the Player can see or remembers to be taken is rejected at once, and a spot it believes free is accepted. If a Building that Player could not see stands on any Cell of the footprint at that moment, the placement is blocked: the Command is still accepted, the Building is not placed and is used up (it does not wait at the HQ), and its full cost comes back. The Player is told "something is in the way" by a note in its own view for one Tick (`blockedPlacements`), which says what was to be placed and where and nothing of what blocked it; the other Player is told nothing. A hidden Unit of the other Player is no block: it is moved aside as before. The Computer Opponent finds its own blocked placement from its view at its next think, and keeps off that footprint until it sees all of it.
_Avoid_: Failed placement, bounced Building

**Power**:
What a Player's Buildings need to work. Each Building kind either **supplies** Power (the HQ a little, a Power Plant a lot), **draws** it, or does neither (tuning: `POWER`). A Player's **supply** and **draw** are the sums over its Buildings standing at that moment, never stored, and a Building's health changes neither. A Player is **short of power** while its draw is more than its supply; level is not short. While a Player is short of power its HQ's production and every one of its training queues get half a Tick's work done each Tick, so a Building or a Unit takes twice the Ticks, and its Turrets take twice their reload (tuning: `SHORT_OF_POWER.workShare`); its Units are not slowed, nothing switches off and nothing is cancelled or refunded, and all of it runs at full speed again from the Tick the Player has enough. Its owner hears of it once, on the change from enough to short. The Computer Opponent keeps itself out of it: a Power Plant comes before any Building that would leave it short, and before anything else when it is short. A Player's view carries its own supply and draw and nothing of the other Player's.
_Avoid_: Energy, electricity, low power, brownout, capacity (for supply), load or usage (for draw)

**Prerequisite**:
A Building a Player must own before it may start a Building of some kind or train a Unit of some kind, as one table in the Simulation says (`PREREQUISITES`): the Vehicle Factory needs a Refinery and a Power Plant, the Turret and the Hospital need a Barracks, and the Rocket Gunner needs a Vehicle Factory; every other kind needs only what it always did, the HQ for a Building and its training Building for a Unit. A kind that lacks one is **locked**: its Command is rejected with the missing Building named, and its button is greyed and reads what it needs. It is asked only when the Command is given and goes by the Buildings standing then, of any health: a kind locks again when the Building it needs is destroyed or sold, and a Building already in production or a Unit already in a queue finishes all the same. A Player's view lists what is locked for that Player and nothing of the other Player's.
_Avoid_: Tech tree, requirement, dependency, unlock (as a noun), tech level

## Units

**Unit**:
Anything a Player trains that moves. Every Unit kind is either Infantry or a Vehicle.

**Infantry**:
The class of Units that go on foot: the Rifleman, the Rocket Gunner, the Medic and the Mechanic. It names the class, never one kind of Unit.
_Avoid_: Foot soldiers, footmen, grunts

**Vehicle**:
The class of Units that drive: the Raider, the Harvester, the Troop Carrier and the Tank.
_Avoid_: Machine, mech, car

**Rifleman**:
An armed Infantry Unit, trained at the Barracks, whose rifle does the same damage to whatever it hits.
_Avoid_: Soldier, trooper; "infantry" for this one kind (Infantry is the whole class)

**Rocket Gunner**:
A fragile armed Infantry Unit, trained at the Barracks, with a launcher that reloads slowly. Its rocket does full damage to Vehicles, three quarters to Buildings and a quarter to Infantry, so a Rifleman beats it. It is Infantry in every rule: it Boards, is Healed and joins Control Groups.
_Avoid_: Rocket soldier, rocketeer, bazooka, grenadier, anti-tank infantry

**Medic**:
An unarmed Infantry Unit, trained at the Hospital, that Heals other Infantry, never itself. It never fires, and an Attack-move is a plain move for it.
_Avoid_: Doctor, healer, nurse, field medic

**Heal**:
To restore health to an Infantry Unit, which is what a Medic does when it Tends one. It costs nothing and never goes above full health.
_Avoid_: Cure, mend, patch up, regenerate

**Mechanic**:
An unarmed Infantry Unit, trained at the Vehicle Factory, that Repairs Vehicles and Buildings and does nothing for Infantry. It never fires, and an Attack-move is a plain move for it.
_Avoid_: Engineer, repairman, technician, fitter

**Repair**:
To restore health to a Vehicle or a Building, which is what a Mechanic does when it Tends one. It costs nothing and never goes above full health.
_Avoid_: Fix, mend, patch up, rebuild, service

**Support Unit**:
A Unit that can Tend: the Medic and the Mechanic. What each kind can help, and how fast, is a number in the tuning file; a kind with no number there is not one.
_Avoid_: Helper, healer, support (alone), utility Unit

**Raider**:
The light attack Vehicle.
_Avoid_: Buggy, jeep, light tank

**Harvester**:
The Vehicle that collects Ore from Ore Fields and carries it to a Refinery. It is unarmed.
_Avoid_: Collector, miner, worker

**Troop Carrier**:
A fast armoured Vehicle with a light gun, trained at the Vehicle Factory. It carries up to five Infantry as Passengers, who Board it and get out when it Unloads.
_Avoid_: APC, transport, personnel carrier, truck

**Tank**:
A slow, heavily armoured Vehicle with a cannon on a turret, trained at the Vehicle Factory. Its cannon does full damage to Vehicles and Buildings and a quarter to Infantry. Its turret turns to what it fires at while its hull faces the way it drives.
_Avoid_: Heavy tank, battle tank, armour (for the Unit), panzer

**Passenger**:
An Infantry Unit inside a Troop Carrier. It is off the Map: it holds no Cell, cannot be seen, hit, Tended or given a Command, does not fire and gives no sight. It keeps its health, and still counts as a living Unit. Only its owner knows how many Passengers a Troop Carrier holds. If the Troop Carrier is destroyed with a Passenger still inside, the Passenger is lost with it.
_Avoid_: Rider, occupant, cargo (cargo is the Ore a Harvester carries), load, garrison

## Controls

**Build tab**:
One of the two sets the side panel splits the HQ's build buttons into, so that a set fits a short window: the **Base tab** (Refinery, Power Plant, Barracks, Vehicle Factory, Hospital) and the **Defence tab** (Turret, Wall). One is on show at a time; a click on a tab or the Tab key shows the other, and the menu keys press the buttons of the tab on show. A tab that is not on show is marked while a Building on it is ready to place. Tabs belong to the person's controls, not to the Match: the Computer Opponent has none and no rule depends on them.
_Avoid_: Page, category, group (a Control Group is something else), build menu page

**Help screen**:
The screen the help key opens over the Match, which stands still under it: every key, what the mouse does, and a few rules as notes. In a window too short for all of it, it scrolls with the mouse wheel and the arrow keys.
_Avoid_: Help menu, manual, tutorial, cheat sheet

**Passenger mark**:
One of the small marks over a Troop Carrier of the person playing, one for each place inside: bright for a place a Passenger has taken, dark for a free one. The other Player's Troop Carriers show none.
_Avoid_: Pip, seat icon

**Power line**:
The line of the side panel under the minimap that shows the person's own Power: a bolt, the draw and the supply as numbers, and a bar that fills as the supply is used. It turns to the warning colour and reads "short" while the Player is short of power. It shows nothing of the other Player's Power.
_Avoid_: Power bar, power meter, energy bar

**Power mark**:
The bolt and number on a build button that say what a Building of that kind would add to the Player's supply ("+100") or to its draw ("-30"). A kind that does neither, such as the Wall, has none.
_Avoid_: Power badge, power cost, power icon

**Control Group**:
A selection of Units the person playing has saved under a number from 1 to 9, to get back with one key. It belongs to the person's controls, not to the Match: the Computer Opponent has none and no rule depends on it.
_Avoid_: Squad, team, hotkey group
